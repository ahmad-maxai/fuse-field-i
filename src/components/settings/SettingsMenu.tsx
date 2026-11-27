import type { SettingsCategoryItem } from '../../data/settingsCategories';
import { SettingsMenuItem } from './SettingsMenuItem';

export interface SettingsMenuProps {
  items: readonly SettingsCategoryItem[];
  onSelectCategory?: (id: string) => void;
}

export function SettingsMenu({ items, onSelectCategory }: SettingsMenuProps) {
  return (
    <nav
      aria-label="Settings categories"
      className="clipmax-scroll min-h-0 flex-1 overflow-y-auto divide-y divide-[rgba(255,255,255,0.12)]"
    >
      {items.map((item) => (
        <SettingsMenuItem
          key={item.id}
          item={item}
          onSelect={onSelectCategory}
        />
      ))}
    </nav>
  );
}
