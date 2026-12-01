import {
  Database,
  Hourglass,
  Info,
  Layers,
  MapPin,
  Radio,
  RefreshCw,
  Shield,
  Smartphone,
} from 'lucide-react';
import type {
  SettingsCategoryId,
  SettingsCategoryItem,
  SettingsIconKey,
} from '../../data/settingsCategories';

export interface SettingsMenuItemProps {
  item: SettingsCategoryItem;
  onSelect?: (id: SettingsCategoryId) => void;
}

const ICON_MAP: Record<SettingsIconKey, typeof Shield> = {
  shield: Shield,
  hourglass: Hourglass,
  'map-pin': MapPin,
  radio: Radio,
  'refresh-cw': RefreshCw,
  database: Database,
  layers: Layers,
  smartphone: Smartphone,
  info: Info,
};

export function SettingsMenuItem({ item, onSelect }: SettingsMenuItemProps) {
  const Icon = ICON_MAP[item.icon];

  return (
    <button
      type="button"
      onClick={() => onSelect?.(item.id)}
      className="squircle-row flex min-h-[42px] w-full flex-1 items-center gap-3.5 px-4 py-1.5 text-left text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] active:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] min-[375px]:gap-4 min-[375px]:px-5 min-[412px]:py-2"
    >
      <Icon
        className="h-[19px] w-[19px] shrink-0 text-[var(--clipmax-fg-primary)] min-[375px]:h-5 min-[375px]:w-5"
        strokeWidth={1.8}
        aria-hidden="true"
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[14px] font-medium leading-tight text-[var(--clipmax-fg-primary)] min-[375px]:text-[15px]">
          {item.label}
        </span>
        {item.description ? (
          <span className="settings-item-desc line-clamp-2 text-[11px] font-normal leading-tight text-[var(--clipmax-fg-muted)] min-[375px]:text-[11.5px] min-[412px]:text-[12px]">
            {item.description}
          </span>
        ) : null}
      </span>
    </button>
  );
}
