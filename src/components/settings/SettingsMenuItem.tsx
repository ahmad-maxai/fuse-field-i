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
import type { SettingsCategoryItem, SettingsIconKey } from '../../data/settingsCategories';

export interface SettingsMenuItemProps {
  item: SettingsCategoryItem;
  onSelect?: (id: string) => void;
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
      className="flex min-h-[56px] w-full items-center gap-4 px-5 py-3.5 text-left text-[#E8EAED] transition-colors duration-150 hover:bg-[#3C4043]/60 active:bg-[#3C4043] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#E8EAED]"
    >
      <Icon
        className="h-5 w-5 shrink-0 text-[#E8EAED]"
        strokeWidth={1.8}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 truncate text-[14px] min-[375px]:text-[15px] font-normal leading-snug text-[#E8EAED]">
        {item.label}
      </span>
    </button>
  );
}
