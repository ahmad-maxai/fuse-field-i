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
  const hasDescription = Boolean(item.description);

  return (
    <button
      type="button"
      onClick={() => onSelect?.(item.id)}
      className={`squircle-row flex w-full items-center gap-4 px-5 text-left text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] active:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] ${
        hasDescription
          ? 'min-h-[72px] py-3 min-[390px]:min-h-[76px]'
          : 'min-h-[56px] py-3.5'
      }`}
    >
      <Icon
        className="h-5 w-5 shrink-0 text-[var(--clipmax-fg-primary)]"
        strokeWidth={1.8}
        aria-hidden="true"
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[14px] font-medium leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[15px]">
          {item.label}
        </span>
        {item.description ? (
          <span className="text-[11.5px] font-normal leading-snug text-[var(--clipmax-fg-muted)] min-[375px]:text-[12px]">
            {item.description}
          </span>
        ) : null}
      </span>
    </button>
  );
}
