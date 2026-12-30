use crate::model::VolumeInfo;
use std::path::Path;
use sysinfo::Disks;

/// Abstraction over mounted disks / USB volumes for testability.
pub trait VolumeProvider: Send + Sync {
    fn list_volumes(&self) -> Vec<VolumeInfo>;
}

/// Live OS disk & removable USB drive provider backed by `sysinfo`.
#[derive(Debug, Default, Clone)]
pub struct SysinfoVolumeProvider;

impl SysinfoVolumeProvider {
    pub fn new() -> Self {
        Self
    }
}

/// Determines whether a mount point represents an external/removable volume on the current OS.
pub fn is_external_mount(mount_point: &Path, is_removable_flag: bool) -> bool {
    if is_removable_flag {
        return true;
    }

    let path_str = mount_point.to_string_lossy();

    #[cfg(target_os = "macos")]
    {
        if path_str.starts_with("/Volumes/") && path_str != "/Volumes" {
            return true;
        }
    }

    #[cfg(target_os = "linux")]
    {
        if path_str.starts_with("/media/")
            || path_str.starts_with("/run/media/")
            || path_str.starts_with("/mnt/")
        {
            return true;
        }
    }

    #[cfg(target_os = "windows")]
    {
        let _ = path_str;
    }

    false
}

/// Filters out OS virtual/system pseudo-mounts that users should never scan directly.
fn is_system_virtual_mount(mount_point: &Path, file_system: &str) -> bool {
    let path_str = mount_point.to_string_lossy();
    let fs_lower = file_system.to_ascii_lowercase();

    if matches!(
        fs_lower.as_str(),
        "devfs" | "tmpfs" | "proc" | "sysfs" | "autofs" | "squashfs" | "overlay" | "cgroup2"
    ) {
        return true;
    }

    #[cfg(target_os = "macos")]
    {
        if path_str.starts_with("/System/Volumes/")
            || path_str.starts_with("/private/var/vm")
            || path_str == "/dev"
        {
            return true;
        }
    }

    #[cfg(target_os = "linux")]
    {
        if path_str.starts_with("/snap/")
            || path_str.starts_with("/boot")
            || path_str.starts_with("/proc")
            || path_str.starts_with("/sys")
            || path_str.starts_with("/dev")
        {
            return true;
        }
    }

    let _ = path_str;
    false
}

impl VolumeProvider for SysinfoVolumeProvider {
    fn list_volumes(&self) -> Vec<VolumeInfo> {
        let disks = Disks::new_with_refreshed_list();
        let mut volumes = Vec::new();

        for disk in disks.list() {
            let mount_point = disk.mount_point().to_path_buf();
            let file_system = disk.file_system().to_string_lossy().to_string();

            if is_system_virtual_mount(&mount_point, &file_system) {
                continue;
            }

            let is_removable = disk.is_removable();
            let is_external = is_external_mount(&mount_point, is_removable);

            let raw_name = disk.name().to_string_lossy().trim().to_string();
            let name = if raw_name.is_empty() {
                mount_point
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| mount_point.to_string_lossy().to_string())
            } else {
                raw_name
            };

            volumes.push(VolumeInfo {
                id: format!("vol:{}", mount_point.to_string_lossy()),
                name,
                mount_point,
                file_system,
                total_bytes: disk.total_space(),
                available_bytes: disk.available_space(),
                is_removable,
                is_external,
            });
        }

        // Put removable / external USB drives first, then sort alphabetically.
        volumes.sort_by(|a, b| {
            b.is_external
                .cmp(&a.is_external)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });
        volumes
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn removable_flag_always_marks_external() {
        let p = PathBuf::from("/some/mount");
        assert!(is_external_mount(&p, true));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_volumes_dir_detected_as_external() {
        assert!(is_external_mount(Path::new("/Volumes/SANDISK_USB"), false));
        assert!(!is_external_mount(Path::new("/"), false));
    }

    #[test]
    fn virtual_filesystems_are_filtered() {
        assert!(is_system_virtual_mount(Path::new("/dev"), "devfs"));
        assert!(is_system_virtual_mount(Path::new("/tmp"), "tmpfs"));
        assert!(!is_system_virtual_mount(Path::new("/Users"), "apfs"));
    }
}
