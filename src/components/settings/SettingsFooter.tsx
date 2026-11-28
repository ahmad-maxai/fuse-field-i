import type { SettingsCategoryItem } from '../../data/settingsCategories';
import { SettingsMenuItem } from './SettingsMenuItem';

export interface SettingsFooterProps {
  item: SettingsCategoryItem;
  onSelect?: (id: string) => void;
}

export function SettingsFooter({ item, onSelect }: SettingsFooterProps) {
  return (
    <footer className="squircle-footer shrink-0 overflow-hidden border-t border-[rgba(255,255,255,0.12)] bg-[#3C4043]/45">
      <SettingsMenuItem item={item} onSelect={onSelect} />
    </footer>
  );
}
