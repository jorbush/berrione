import { translateSource, useI18n } from '../lib/i18n';
import type { SourceKind } from '../types/ipc';

interface SourceBadgeProps {
  source: SourceKind;
}

const dotColorMap: Record<SourceKind['kind'], string> = {
  local: 'bg-[var(--source-local)]',
  usb: 'bg-[var(--source-usb)]',
  google_drive: 'bg-[var(--source-drive)]',
};

export function SourceBadge({ source }: SourceBadgeProps) {
  const { locale } = useI18n();
  return (
    <span className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] min-w-0">
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColorMap[source.kind]}`}
      />
      <span className="truncate">{translateSource(locale, source)}</span>
    </span>
  );
}
