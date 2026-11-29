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
      className="clipmax-scroll min-h-0 flex-1 divide-y divide-[var(--clipmax-border-subtle)] overflow-y-auto"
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
