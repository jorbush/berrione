import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { DriveConnectModal } from './components/DriveConnectModal';
import { DuplicateList } from './components/DuplicateList';
import { EmptyStateDiagram } from './components/EmptyStateDiagram';
import { FilePreviewPane } from './components/FilePreviewPane';
import { ScanControls } from './components/ScanControls';
import { SettingsModal } from './components/SettingsModal';
import { SourceSidebar } from './components/SourceSidebar';
import { formatBytes } from './lib/format';
import { useI18n } from './lib/i18n';
import {
  cancelScan,
  connectDrive,
  deleteDuplicates,
  disconnectDrive,
  fetchE2eBootstrap,
  getDriveStatus,
  listVolumes,
  normalizeApiError,
  pickLocalDirectory,
  revealInFileManager,
  smartSelect,
  startScan,
  subscribeScanProgress,
} from './lib/tauri';
import type {
  DeleteMode,
  DriveAuthStatus,
  DuplicateGroup,
  FileEntry,
  ScanConfig,
  ScanProgress,
  ScanReport,
  ScanRoot,
  SelectionStrategy,
  VolumeInfo,
} from './types/ipc';

const DEFAULT_EXCLUDE_GLOBS =
  '**/.git/**, **/node_modules/**, **/target/**, **/.DS_Store, **/Thumbs.db';

export function App() {
  const { t } = useI18n();
  const [localFolders, setLocalFolders] = useState<string[]>([]);
  const [volumes, setVolumes] = useState<VolumeInfo[]>([]);
  const [selectedVolumeIds, setSelectedVolumeIds] = useState<Set<string>>(new Set());
  const [gdriveStatus, setGdriveStatus] = useState<DriveAuthStatus>({
    connected: false,
    account_email: null,
    has_env_client_id: false,
  });
  const [includeGdrive, setIncludeGdrive] = useState(false);

  // Scan configuration
  const [minSizeBytes, setMinSizeBytes] = useState(1);
  const [includeHidden, setIncludeHidden] = useState(false);
  const [excludeGlobsText, setExcludeGlobsText] = useState(DEFAULT_EXCLUDE_GLOBS);

  // Scan & results state
  const [isScanning, setIsScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [inspected, setInspected] = useState<{ file: FileEntry; group: DuplicateGroup } | null>(
    null,
  );

  // Modals & banners
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDriveModal, setShowDriveModal] = useState(false);
  const [isConnectingDrive, setIsConnectingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const refreshVolumes = useCallback(async () => {
    try {
      const list = await listVolumes();
      setVolumes(list);
    } catch (err) {
      setBanner({ kind: 'error', text: normalizeApiError(err).message });
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const e2e = await fetchE2eBootstrap();
        if (!active) return;
        if (e2e) {
          setLocalFolders([e2e.computer_root]);
          setVolumes(e2e.volumes);
          setSelectedVolumeIds(new Set(e2e.volumes.map((v) => v.id)));
          setGdriveStatus(e2e.gdrive);
          setIncludeGdrive(e2e.gdrive.connected);
          return;
        }
        const [vols, drive] = await Promise.all([listVolumes(), getDriveStatus()]);
        if (!active) return;
        setVolumes(vols);
        setGdriveStatus(drive);
        setIncludeGdrive(drive.connected);
      } catch (err) {
        if (active) {
          setBanner({ kind: 'error', text: normalizeApiError(err).message });
        }
      }
    })();

    let unlisten: (() => void) | undefined;
    subscribeScanProgress((p) => {
      if (active) setProgress(p);
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const selectedScanRoots = useMemo<ScanRoot[]>(() => {
    const roots: ScanRoot[] = localFolders.map((path) => ({
      path,
      source: { kind: 'local' },
    }));
    for (const vol of volumes) {
      if (!selectedVolumeIds.has(vol.id)) continue;
      roots.push({
        path: vol.mount_point,
        source:
          vol.is_external || vol.is_removable
            ? { kind: 'usb', volume_name: vol.name, mount_point: vol.mount_point }
            : { kind: 'local' },
      });
    }
    return roots;
  }, [localFolders, volumes, selectedVolumeIds]);

  const selectedUsbCount = useMemo(
    () =>
      volumes.filter((v) => (v.is_external || v.is_removable) && selectedVolumeIds.has(v.id))
        .length,
    [volumes, selectedVolumeIds],
  );

  const canScan = selectedScanRoots.length > 0 || (includeGdrive && gdriveStatus.connected);

  const handleStartScan = useCallback(async () => {
    if (!canScan || isScanning) return;
    setBanner(null);
    setIsScanning(true);
    setProgress({
      phase: 'discovering',
      files_discovered: 0,
      files_hashed: 0,
      files_to_hash: 0,
      bytes_hashed: 0,
      current_item: null,
    });

    const config: ScanConfig = {
      roots: selectedScanRoots,
      include_gdrive: includeGdrive && gdriveStatus.connected,
      min_size_bytes: minSizeBytes,
      include_hidden: includeHidden,
      follow_symlinks: false,
      exclude_globs: excludeGlobsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };

    try {
      const result = await startScan(config);
      setReport(result);
      setSelectedFileIds(new Set());
      const firstGroup = result.groups[0] ?? null;
      const firstFile = firstGroup?.files[0] ?? null;
      setInspected(firstGroup && firstFile ? { file: firstFile, group: firstGroup } : null);
    } catch (err) {
      const apiErr = normalizeApiError(err);
      if (apiErr.code !== 'CANCELLED') {
        setBanner({ kind: 'error', text: apiErr.message });
      }
    } finally {
      setIsScanning(false);
    }
  }, [
    canScan,
    isScanning,
    selectedScanRoots,
    includeGdrive,
    gdriveStatus.connected,
    minSizeBytes,
    includeHidden,
    excludeGlobsText,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        setShowSettingsModal((open) => !open);
        return;
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key === 'Enter' &&
        !showDeleteModal &&
        !showDriveModal &&
        !showSettingsModal
      ) {
        e.preventDefault();
        void handleStartScan();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'r' && !isScanning) {
        e.preventDefault();
        void refreshVolumes();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleStartScan,
    refreshVolumes,
    isScanning,
    showDeleteModal,
    showDriveModal,
    showSettingsModal,
  ]);

  const handleAddFolderPicker = async () => {
    const picked = await pickLocalDirectory();
    if (picked) {
      setLocalFolders((prev) => (prev.includes(picked) ? prev : [...prev, picked]));
    }
  };

  const handleAddFolderManual = (path: string) => {
    setLocalFolders((prev) => (prev.includes(path) ? prev : [...prev, path]));
  };

  const handleRemoveLocalFolder = (path: string) => {
    setLocalFolders((prev) => prev.filter((p) => p !== path));
  };

  const handleToggleVolume = (volumeId: string) => {
    setSelectedVolumeIds((prev) => {
      const next = new Set(prev);
      if (next.has(volumeId)) next.delete(volumeId);
      else next.add(volumeId);
      return next;
    });
  };

  const handleCancelScan = async () => {
    await cancelScan();
  };

  const handleToggleFile = (fileId: string) => {
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  };

  const handleSmartSelect = async (strategy: SelectionStrategy) => {
    if (!report) return;
    try {
      const ids = await smartSelect(report.groups, strategy);
      setSelectedFileIds(new Set(ids));
    } catch (err) {
      setBanner({ kind: 'error', text: normalizeApiError(err).message });
    }
  };

  const handleConfirmDelete = async (mode: DeleteMode, allowDeleteAll: boolean) => {
    if (!report) return;
    setIsDeleting(true);
    setBanner(null);

    try {
      const deleteReport = await deleteDuplicates({
        groups: report.groups,
        selected_file_ids: Array.from(selectedFileIds),
        mode,
        allow_delete_all: allowDeleteAll,
      });

      const deletedIds = new Set(
        deleteReport.outcomes.filter((o) => o.success).map((o) => o.file_id),
      );

      const remainingGroups: DuplicateGroup[] = [];
      for (const group of report.groups) {
        const remainingFiles = group.files.filter((f) => !deletedIds.has(f.id));
        if (remainingFiles.length >= 2) {
          remainingGroups.push({
            ...group,
            files: remainingFiles,
            reclaimable_bytes: group.file_size * (remainingFiles.length - 1),
          });
        }
      }

      const nextReport: ScanReport = {
        ...report,
        groups: remainingGroups,
        duplicate_group_count: remainingGroups.length,
        duplicate_file_count: remainingGroups.reduce((acc, g) => acc + g.files.length, 0),
        total_reclaimable_bytes: remainingGroups.reduce((acc, g) => acc + g.reclaimable_bytes, 0),
      };

      setReport(nextReport);
      setSelectedFileIds(new Set());
      setInspected(null);
      setShowDeleteModal(false);

      const baseMsg = t(
        mode === 'trash' ? 'deleteModal.resultTrash' : 'deleteModal.resultPermanent',
        {
          count: deleteReport.deleted_count,
          size: formatBytes(deleteReport.total_freed_bytes),
        },
      );
      const failSuffix =
        deleteReport.failed_count > 0
          ? t('deleteModal.resultFailed', { count: deleteReport.failed_count })
          : '';

      setBanner({
        kind: deleteReport.failed_count > 0 ? 'error' : 'success',
        text: `${baseMsg}${failSuffix}`,
      });
    } catch (err) {
      setBanner({ kind: 'error', text: normalizeApiError(err).message });
      setShowDeleteModal(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConnectDrive = async (clientId: string, clientSecret: string) => {
    setIsConnectingDrive(true);
    setDriveError(null);
    try {
      const status = await connectDrive(clientId, clientSecret);
      setGdriveStatus(status);
      setIncludeGdrive(status.connected);
      setShowDriveModal(false);
    } catch (err) {
      setDriveError(normalizeApiError(err).message);
    } finally {
      setIsConnectingDrive(false);
    }
  };

  const handleDisconnectDrive = async () => {
    try {
      const status = await disconnectDrive();
      setGdriveStatus(status);
      setIncludeGdrive(false);
    } catch (err) {
      setBanner({ kind: 'error', text: normalizeApiError(err).message });
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <SourceSidebar
        localFolders={localFolders}
        volumes={volumes}
        selectedVolumeIds={selectedVolumeIds}
        gdriveStatus={gdriveStatus}
        includeGdrive={includeGdrive}
        isScanning={isScanning}
        onAddFolderPicker={handleAddFolderPicker}
        onAddFolderManual={handleAddFolderManual}
        onRemoveLocalFolder={handleRemoveLocalFolder}
        onToggleVolume={handleToggleVolume}
        onRefreshVolumes={refreshVolumes}
        onToggleGdrive={setIncludeGdrive}
        onOpenGdriveModal={() => {
          setDriveError(null);
          setShowDriveModal(true);
        }}
        onDisconnectGdrive={handleDisconnectDrive}
        onOpenSettings={() => setShowSettingsModal(true)}
      />

      <main className="flex flex-1 flex-col min-w-0 overflow-hidden bg-[var(--bg-canvas)]">
        <ScanControls
          isScanning={isScanning}
          canScan={canScan}
          progress={progress}
          minSizeBytes={minSizeBytes}
          includeHidden={includeHidden}
          excludeGlobsText={excludeGlobsText}
          onMinSizeChange={setMinSizeBytes}
          onIncludeHiddenChange={setIncludeHidden}
          onExcludeGlobsChange={setExcludeGlobsText}
          onStartScan={handleStartScan}
          onCancelScan={handleCancelScan}
        />

        {banner && (
          <div
            role="status"
            data-testid="status-banner"
            className={`flex items-center justify-between gap-3 border-b px-6 py-3 text-xs ${
              banner.kind === 'error'
                ? 'border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] text-[var(--text-primary)]'
                : 'border-[var(--semantic-ok-border)] bg-[var(--semantic-ok-soft)] text-[var(--text-primary)]'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.kind === 'error' ? (
                <AlertCircle
                  className="h-4 w-4 shrink-0 text-[var(--semantic-danger)]"
                  strokeWidth={1.5}
                />
              ) : (
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-[var(--semantic-ok)]"
                  strokeWidth={1.5}
                />
              )}
              <span>{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--text-primary)]"
            >
              {t('action.dismiss')}
            </button>
          </div>
        )}

        {report ? (
          <div className="flex flex-1 min-h-0 overflow-hidden">
            <DuplicateList
              report={report}
              selectedFileIds={selectedFileIds}
              activeFileId={inspected?.file.id ?? null}
              onToggleFile={handleToggleFile}
              onInspectFile={(file, group) => setInspected({ file, group })}
              onSmartSelect={handleSmartSelect}
              onClearSelection={() => setSelectedFileIds(new Set())}
              onOpenDeleteModal={() => setShowDeleteModal(true)}
            />
            <FilePreviewPane
              file={inspected?.file ?? null}
              group={inspected?.group ?? null}
              isSelectedForDelete={inspected ? selectedFileIds.has(inspected.file.id) : false}
              onRevealLocal={(p) => {
                revealInFileManager(p).catch(() => {});
              }}
            />
          </div>
        ) : (
          <EmptyStateDiagram
            canScan={canScan}
            localCount={localFolders.length}
            usbCount={selectedUsbCount}
            gdriveEnabled={includeGdrive && gdriveStatus.connected}
            onStartScan={handleStartScan}
          />
        )}
      </main>

      {showSettingsModal && <SettingsModal onClose={() => setShowSettingsModal(false)} />}

      {showDeleteModal && report && (
        <DeleteConfirmModal
          groups={report.groups}
          selectedFileIds={selectedFileIds}
          isDeleting={isDeleting}
          onCancel={() => setShowDeleteModal(false)}
          onConfirm={handleConfirmDelete}
        />
      )}

      {showDriveModal && (
        <DriveConnectModal
          hasEnvClientId={gdriveStatus.has_env_client_id}
          isConnecting={isConnectingDrive}
          error={driveError}
          onCancel={() => setShowDriveModal(false)}
          onConnect={handleConnectDrive}
        />
      )}
    </div>
  );
}

export default App;
