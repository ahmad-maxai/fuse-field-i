import type {
  SettingsCategoryId,
  SettingsCategoryItem,
} from '../../data/settingsCategories';
import { SettingsMenuItem } from './SettingsMenuItem';

export interface SettingsFooterProps {
  item: SettingsCategoryItem;
  onSelect?: (id: SettingsCategoryId) => void;
}

export function SettingsFooter({ item, onSelect }: SettingsFooterProps) {
  return (
    <footer className="squircle-footer shrink-0 overflow-hidden border-t border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary-soft)]">
      <SettingsMenuItem item={item} onSelect={onSelect} />
    </footer>
  );
}
