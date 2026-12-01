import type {
  SettingsCategoryId,
  SettingsCategoryItem,
} from '../../data/settingsCategories';
import { SettingsMenuItem } from './SettingsMenuItem';

export interface SettingsMenuProps {
  items: readonly SettingsCategoryItem[];
  onSelectCategory?: (id: SettingsCategoryId) => void;
}

export function SettingsMenu({
  items,
  onSelectCategory,
}: SettingsMenuProps) {
  return (
    <nav
      aria-label="Settings categories"
      className="flex min-h-0 flex-1 flex-col divide-y divide-[var(--clipmax-border-subtle)] overflow-hidden"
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
