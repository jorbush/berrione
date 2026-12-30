use crate::error::{CoreError, Result};
use md5::Md5;
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use tokio_util::sync::CancellationToken;

/// Number of bytes sampled from the start and end of a file during Stage 2 partial hashing.
pub const PARTIAL_SAMPLE_BYTES: usize = 4096;
/// Streaming buffer size for full cryptographic hashes.
pub const STREAM_BUFFER_BYTES: usize = 64 * 1024;

/// Computes a fast partial BLAKE3 digest over the first 4 KiB and last 4 KiB of a file.
/// For files `<= 8 KiB`, hashes the entire file.
pub fn partial_blake3(path: &Path, cancel: &CancellationToken) -> Result<String> {
    if cancel.is_cancelled() {
        return Err(CoreError::Cancelled);
    }

    let mut file = File::open(path).map_err(|source| CoreError::IoPath {
        path: path.to_path_buf(),
        source,
    })?;

    let len = file
        .metadata()
        .map_err(|source| CoreError::IoPath {
            path: path.to_path_buf(),
            source,
        })?
        .len();

    let mut hasher = blake3::Hasher::new();

    if len <= (PARTIAL_SAMPLE_BYTES as u64) * 2 {
        let mut buf = Vec::with_capacity(usize::try_from(len).unwrap_or(PARTIAL_SAMPLE_BYTES * 2));
        file.read_to_end(&mut buf)
            .map_err(|source| CoreError::IoPath {
                path: path.to_path_buf(),
                source,
            })?;
        hasher.update(&buf);
    } else {
        let mut head = [0u8; PARTIAL_SAMPLE_BYTES];
        file.read_exact(&mut head)
            .map_err(|source| CoreError::IoPath {
                path: path.to_path_buf(),
                source,
            })?;
        hasher.update(&head);

        if cancel.is_cancelled() {
            return Err(CoreError::Cancelled);
        }

        let tail_offset = len.saturating_sub(PARTIAL_SAMPLE_BYTES as u64);
        file.seek(SeekFrom::Start(tail_offset))
            .map_err(|source| CoreError::IoPath {
                path: path.to_path_buf(),
                source,
            })?;
        let mut tail = [0u8; PARTIAL_SAMPLE_BYTES];
        file.read_exact(&mut tail)
            .map_err(|source| CoreError::IoPath {
                path: path.to_path_buf(),
                source,
            })?;
        hasher.update(&tail);
    }

    Ok(hasher.finalize().to_hex().to_string())
}

/// Computes a full streaming BLAKE3 digest of a file with cooperative cancellation.
pub fn full_blake3(path: &Path, cancel: &CancellationToken) -> Result<String> {
    let mut file = File::open(path).map_err(|source| CoreError::IoPath {
        path: path.to_path_buf(),
        source,
    })?;
    let mut hasher = blake3::Hasher::new();
    let mut buf = vec![0u8; STREAM_BUFFER_BYTES];

    loop {
        if cancel.is_cancelled() {
            return Err(CoreError::Cancelled);
        }
        let read = file.read(&mut buf).map_err(|source| CoreError::IoPath {
            path: path.to_path_buf(),
            source,
        })?;
        if read == 0 {
            break;
        }
        hasher.update(&buf[..read]);
    }

    Ok(hasher.finalize().to_hex().to_string())
}

/// Computes a full streaming SHA-256 hex digest (lowercase) for zero-download Google Drive matching.
pub fn full_sha256(path: &Path, cancel: &CancellationToken) -> Result<String> {
    let mut file = File::open(path).map_err(|source| CoreError::IoPath {
        path: path.to_path_buf(),
        source,
    })?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; STREAM_BUFFER_BYTES];

    loop {
        if cancel.is_cancelled() {
            return Err(CoreError::Cancelled);
        }
        let read = file.read(&mut buf).map_err(|source| CoreError::IoPath {
            path: path.to_path_buf(),
            source,
        })?;
        if read == 0 {
            break;
        }
        hasher.update(&buf[..read]);
    }

    Ok(hex::encode(hasher.finalize()))
}

/// Computes a full streaming MD5 hex digest (lowercase) for legacy Google Drive fallback matching.
pub fn full_md5(path: &Path, cancel: &CancellationToken) -> Result<String> {
    let mut file = File::open(path).map_err(|source| CoreError::IoPath {
        path: path.to_path_buf(),
        source,
    })?;
    let mut hasher = Md5::new();
    let mut buf = vec![0u8; STREAM_BUFFER_BYTES];

    loop {
        if cancel.is_cancelled() {
            return Err(CoreError::Cancelled);
        }
        let read = file.read(&mut buf).map_err(|source| CoreError::IoPath {
            path: path.to_path_buf(),
            source,
        })?;
        if read == 0 {
            break;
        }
        hasher.update(&buf[..read]);
    }

    Ok(hex::encode(hasher.finalize()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::NamedTempFile;

    #[test]
    fn identical_files_match_all_hashes() {
        let cancel = CancellationToken::new();
        let mut f1 = NamedTempFile::new().expect("temp file 1");
        let mut f2 = NamedTempFile::new().expect("temp file 2");
        let payload = vec![0x42u8; 20_000];
        f1.write_all(&payload).expect("write f1");
        f2.write_all(&payload).expect("write f2");

        assert_eq!(
            partial_blake3(f1.path(), &cancel).expect("p1"),
            partial_blake3(f2.path(), &cancel).expect("p2")
        );
        assert_eq!(
            full_blake3(f1.path(), &cancel).expect("b1"),
            full_blake3(f2.path(), &cancel).expect("b2")
        );
        assert_eq!(
            full_sha256(f1.path(), &cancel).expect("s1"),
            full_sha256(f2.path(), &cancel).expect("s2")
        );
        assert_eq!(
            full_md5(f1.path(), &cancel).expect("m1"),
            full_md5(f2.path(), &cancel).expect("m2")
        );
    }

    #[test]
    fn partial_blake3_detects_head_and_tail_differences_while_full_catches_middle() {
        let cancel = CancellationToken::new();
        let mut base = vec![0xAAu8; 24_000];
        let mut diff_head = base.clone();
        diff_head[0] = 0xBB;
        let mut diff_tail = base.clone();
        let last = diff_tail.len() - 1;
        diff_tail[last] = 0xCC;
        let mut diff_mid = base.clone();
        diff_mid[12_000] = 0xDD;

        let write_tmp = |data: &[u8]| {
            let mut f = NamedTempFile::new().expect("tmp");
            f.write_all(data).expect("write");
            f
        };

        let f_base = write_tmp(&base);
        let f_head = write_tmp(&diff_head);
        let f_tail = write_tmp(&diff_tail);
        let f_mid = write_tmp(&diff_mid);

        // Head & tail differ at Stage 2 partial hash.
        assert_ne!(
            partial_blake3(f_base.path(), &cancel).expect("base"),
            partial_blake3(f_head.path(), &cancel).expect("head")
        );
        assert_ne!(
            partial_blake3(f_base.path(), &cancel).expect("base"),
            partial_blake3(f_tail.path(), &cancel).expect("tail")
        );
        // Middle difference collides on Stage 2 partial hash...
        assert_eq!(
            partial_blake3(f_base.path(), &cancel).expect("base"),
            partial_blake3(f_mid.path(), &cancel).expect("mid")
        );
        // ...and is caught by Stage 3 full hash.
        assert_ne!(
            full_blake3(f_base.path(), &cancel).expect("base"),
            full_blake3(f_mid.path(), &cancel).expect("mid")
        );
        base.clear();
    }

    #[test]
    fn cancellation_aborts_hashing() {
        let cancel = CancellationToken::new();
        cancel.cancel();
        let mut f = NamedTempFile::new().expect("tmp");
        f.write_all(b"hello").expect("write");

        assert!(matches!(
            partial_blake3(f.path(), &cancel),
            Err(CoreError::Cancelled)
        ));
        assert!(matches!(
            full_blake3(f.path(), &cancel),
            Err(CoreError::Cancelled)
        ));
    }
}
