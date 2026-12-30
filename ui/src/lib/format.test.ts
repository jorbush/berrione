import { describe, expect, it } from 'vitest';
import type { DuplicateGroup } from '../types/ipc';
import {
  computeReclaimBySource,
  findUnsafeFullGroups,
  formatBytes,
  isCrossSourceGroup,
  phaseLabel,
  sourceLabel,
  splitDisplayPath,
} from './format';

describe('format utilities', () => {
  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(24_576)).toBe('24 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('produces readable labels for sources and scan phases', () => {
    expect(sourceLabel({ kind: 'local' })).toBe('Computer');
    expect(
      sourceLabel({ kind: 'usb', volume_name: 'SANDISK', mount_point: '/Volumes/SANDISK' }),
    ).toBe('USB · SANDISK');
    expect(sourceLabel({ kind: 'google_drive', account_email: 'a@b.com' })).toBe('Google Drive');
    expect(phaseLabel('partial_hashing')).toContain('BLAKE3');
  });

  it('detects cross-source groups and unsafe full-group selections', () => {
    const group: DuplicateGroup = {
      group_id: 'g1',
      hash_algorithm: 'sha256',
      hash_hex: 'abcdef0123456789',
      file_size: 4096,
      reclaimable_bytes: 4096,
      files: [
        {
          id: 'f1',
          name: 'doc.pdf',
          display_path: '/Users/a/doc.pdf',
          local_path: '/Users/a/doc.pdf',
          drive_file_id: null,
          size: 4096,
          modified_at: null,
          source: { kind: 'local' },
          remote_sha256: null,
          remote_md5: null,
        },
        {
          id: 'f2',
          name: 'doc.pdf',
          display_path: 'My Drive/doc.pdf',
          local_path: null,
          drive_file_id: 'drv1',
          size: 4096,
          modified_at: null,
          source: { kind: 'google_drive', account_email: 'a@b.com' },
          remote_sha256: 'abcdef0123456789',
          remote_md5: null,
        },
      ],
    };

    expect(isCrossSourceGroup(group)).toBe(true);
    expect(findUnsafeFullGroups([group], new Set(['f1']))).toHaveLength(0);
    expect(findUnsafeFullGroups([group], new Set(['f1', 'f2']))).toHaveLength(1);
    expect(computeReclaimBySource([group])).toEqual({
      localBytes: 0,
      usbBytes: 0,
      driveBytes: 4096,
      totalBytes: 4096,
    });
  });

  it('splits deep paths so filenames stay visible beside trailing parent folders', () => {
    expect(
      splitDisplayPath('/var/folders/jx/tmp/computer/Reports/Q4.pdf', 'Q4.pdf'),
    ).toEqual({
      fileName: 'Q4.pdf',
      parentTrail: '…/computer/Reports',
    });
    expect(splitDisplayPath('My Drive/Finance/doc.pdf', 'doc.pdf')).toEqual({
      fileName: 'doc.pdf',
      parentTrail: 'My Drive/Finance',
    });
  });
});
