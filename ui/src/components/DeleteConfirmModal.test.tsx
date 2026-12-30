import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { DuplicateGroup } from '../types/ipc';
import { DeleteConfirmModal } from './DeleteConfirmModal';

const group: DuplicateGroup = {
  group_id: 'g1',
  hash_algorithm: 'blake3',
  hash_hex: 'deadbeef',
  file_size: 2048,
  reclaimable_bytes: 2048,
  files: [
    {
      id: 'f1',
      name: 'a.txt',
      display_path: '/tmp/a.txt',
      local_path: '/tmp/a.txt',
      drive_file_id: null,
      size: 2048,
      modified_at: null,
      source: { kind: 'local' },
      remote_sha256: null,
      remote_md5: null,
    },
    {
      id: 'f2',
      name: 'b.txt',
      display_path: '/Volumes/USB/b.txt',
      local_path: '/Volumes/USB/b.txt',
      drive_file_id: null,
      size: 2048,
      modified_at: null,
      source: { kind: 'usb', volume_name: 'USB', mount_point: '/Volumes/USB' },
      remote_sha256: null,
      remote_md5: null,
    },
  ],
};

describe('DeleteConfirmModal', () => {
  it('blocks deletion when all copies in a group are selected unless explicitly overridden', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(
      <DeleteConfirmModal
        groups={[group]}
        selectedFileIds={new Set(['f1', 'f2'])}
        isDeleting={false}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByTestId('guardrail-warning')).toBeInTheDocument();
    const confirmBtn = screen.getByTestId('confirm-delete-btn');
    expect(confirmBtn).toBeDisabled();

    await user.click(screen.getByTestId('override-guardrail-checkbox'));
    expect(confirmBtn).toBeEnabled();

    await user.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledWith('trash', true);
  });

  it('defaults to Trash mode when deleting only redundant copies', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(
      <DeleteConfirmModal
        groups={[group]}
        selectedFileIds={new Set(['f2'])}
        isDeleting={false}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.queryByTestId('guardrail-warning')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('confirm-delete-btn'));
    expect(onConfirm).toHaveBeenCalledWith('trash', false);
  });
});
