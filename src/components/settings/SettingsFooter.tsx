import { Info } from 'lucide-react';
import type {
  SettingsCategoryId,
  SettingsCategoryItem,
} from '../../data/settingsCategories';

export interface SettingsFooterProps {
  item: SettingsCategoryItem;
  onSelect?: (id: SettingsCategoryId) => void;
}

export function SettingsFooter({ item, onSelect }: SettingsFooterProps) {
  return (
    <footer className="squircle-footer shrink-0 border-t border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary-soft)] px-3 py-1">
      <button
        type="button"
        onClick={() => onSelect?.(item.id)}
        className="squircle-row mx-auto flex min-h-[44px] w-full items-center justify-center gap-2 px-4 py-1.5 text-center text-[14px] font-medium text-[var(--clipmax-fg-muted)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] hover:text-[var(--clipmax-fg-primary)] active:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
      >
        <Info
          className="h-[17px] w-[17px] shrink-0"
          strokeWidth={1.85}
          aria-hidden="true"
        />
        <span>{item.label}</span>
      </button>
    </footer>
  );
}
