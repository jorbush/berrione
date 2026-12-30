import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ScanReport } from '../types/ipc';
import { DuplicateList } from './DuplicateList';

const sampleReport: ScanReport = {
  total_files_scanned: 12,
  total_bytes_scanned: 100_000,
  duplicate_group_count: 2,
  duplicate_file_count: 5,
  total_reclaimable_bytes: 30_720,
  duration_ms: 42,
  warnings: [],
  groups: [
    {
      group_id: 'grp:sha256:1',
      hash_algorithm: 'sha256',
      hash_hex: '1111222233334444',
      file_size: 10_240,
      reclaimable_bytes: 20_480,
      files: [
        {
          id: 'local-1',
          name: 'budget.pdf',
          display_path: '/Users/dev/budget.pdf',
          local_path: '/Users/dev/budget.pdf',
          drive_file_id: null,
          size: 10_240,
          modified_at: '2026-01-01T00:00:00Z',
          source: { kind: 'local' },
          remote_sha256: null,
          remote_md5: null,
        },
        {
          id: 'usb-1',
          name: 'budget-usb.pdf',
          display_path: '/Volumes/USB/budget-usb.pdf',
          local_path: '/Volumes/USB/budget-usb.pdf',
          drive_file_id: null,
          size: 10_240,
          modified_at: '2026-01-02T00:00:00Z',
          source: { kind: 'usb', volume_name: 'USB', mount_point: '/Volumes/USB' },
          remote_sha256: null,
          remote_md5: null,
        },
        {
          id: 'drv-1',
          name: 'budget-drive.pdf',
          display_path: 'My Drive/budget-drive.pdf',
          local_path: null,
          drive_file_id: 'drv_id_1',
          size: 10_240,
          modified_at: '2026-01-03T00:00:00Z',
          source: { kind: 'google_drive', account_email: 'u@example.com' },
          remote_sha256: '1111222233334444',
          remote_md5: null,
        },
      ],
    },
    {
      group_id: 'grp:sha256:2',
      hash_algorithm: 'sha256',
      hash_hex: '5555666677778888',
      file_size: 10_240,
      reclaimable_bytes: 10_240,
      files: [
        {
          id: 'drv-2a',
          name: 'archive-a.zip',
          display_path: 'My Drive/archive-a.zip',
          local_path: null,
          drive_file_id: 'drv_id_2a',
          size: 10_240,
          modified_at: '2026-01-03T00:00:00Z',
          source: { kind: 'google_drive', account_email: 'u@example.com' },
          remote_sha256: '5555666677778888',
          remote_md5: null,
        },
        {
          id: 'drv-2b',
          name: 'archive-b.zip',
          display_path: 'My Drive/archive-b.zip',
          local_path: null,
          drive_file_id: 'drv_id_2b',
          size: 10_240,
          modified_at: '2026-01-04T00:00:00Z',
          source: { kind: 'google_drive', account_email: 'u@example.com' },
          remote_sha256: '5555666677778888',
          remote_md5: null,
        },
      ],
    },
  ],
};

describe('DuplicateList', () => {
  it('filters cross-source groups and triggers smart selection', async () => {
    const user = userEvent.setup();
    const onSmartSelect = vi.fn();

    render(
      <DuplicateList
        report={sampleReport}
        selectedFileIds={new Set()}
        activeFileId={null}
        onToggleFile={vi.fn()}
        onInspectFile={vi.fn()}
        onSmartSelect={onSmartSelect}
        onClearSelection={vi.fn()}
        onOpenDeleteModal={vi.fn()}
      />,
    );

    expect(screen.getAllByTestId('duplicate-group')).toHaveLength(2);

    await user.click(screen.getByTestId('filter-cross_source'));
    expect(screen.getAllByTestId('duplicate-group')).toHaveLength(1);

    await user.click(screen.getByTestId('smart-select-btn'));
    expect(onSmartSelect).toHaveBeenCalledWith('prefer_local_over_all');
  });

  it('displays last-copy guardrail warning when all copies in a group are checked', () => {
    render(
      <DuplicateList
        report={sampleReport}
        selectedFileIds={new Set(['drv-2a', 'drv-2b'])}
        activeFileId={null}
        onToggleFile={vi.fn()}
        onInspectFile={vi.fn()}
        onSmartSelect={vi.fn()}
        onClearSelection={vi.fn()}
        onOpenDeleteModal={vi.fn()}
      />,
    );

    expect(screen.getByTestId('unsafe-all-copies-banner')).toBeInTheDocument();
  });
});
