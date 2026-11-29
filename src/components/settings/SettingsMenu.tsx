import { useLayoutEffect, useRef } from 'react';
import type {
  SettingsCategoryId,
  SettingsCategoryItem,
} from '../../data/settingsCategories';
import { SettingsMenuItem } from './SettingsMenuItem';

export interface SettingsMenuProps {
  items: readonly SettingsCategoryItem[];
  onSelectCategory?: (id: SettingsCategoryId) => void;
  initialScrollTop?: number;
  onScrollPositionChange?: (scrollTop: number) => void;
}

export function SettingsMenu({
  items,
  onSelectCategory,
  initialScrollTop = 0,
  onScrollPositionChange,
}: SettingsMenuProps) {
  const navRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const node = navRef.current;
    if (!node) return;
    if (initialScrollTop > 0) {
      node.scrollTop = initialScrollTop;
    }
  }, [initialScrollTop]);

  return (
    <nav
      ref={navRef}
      aria-label="Settings categories"
      onScroll={(event) => onScrollPositionChange?.(event.currentTarget.scrollTop)}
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
