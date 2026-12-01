import type { ReactNode } from 'react';
import {
  ArrowLeft,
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
import type { SettingsCategoryItem, SettingsIconKey } from '../../../data/settingsCategories';
import { FloatingScrollViewport } from '../../ui';

const DETAIL_ICON_MAP: Record<SettingsIconKey, typeof Shield> = {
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

export interface SettingsDetailShellProps {
  category: SettingsCategoryItem;
  onBack: () => void;
  children: ReactNode;
}

export function SettingsDetailShell({
  category,
  onBack,
  children,
}: SettingsDetailShellProps) {
  const Icon = DETAIL_ICON_MAP[category.icon];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Fixed category header without hard divider line so scroll fades blend naturally */}
      <header className="shrink-0 px-5 pt-4 pb-2.5">
        <div className="flex items-center gap-3">
          <Icon
            className="h-5 w-5 shrink-0 text-[var(--clipmax-fg-primary)]"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[17px] font-semibold leading-tight text-[var(--clipmax-fg-primary)] min-[390px]:text-[18px]">
              {category.label}
            </h1>
            {category.description ? (
              <p className="mt-0.5 text-[12px] leading-snug text-[var(--clipmax-fg-muted)]">
                {category.description}
              </p>
            ) : null}
          </div>
        </div>
      </header>

      {/* Independently scrollable category content with top/bottom scroll-edge fades */}
      <FloatingScrollViewport
        fadeSurface="sheet"
        scrollDataAttr="data-settings-detail-scroll"
        className="min-h-0 flex-1"
        contentClassName="px-4 pt-2 pb-6"
      >
        <div className="flex flex-col gap-5">{children}</div>
      </FloatingScrollViewport>

      {/* Persistent compact content-hugging Back pill anchored at bottom */}
      <footer className="flex shrink-0 justify-center px-4 pt-2.5 pb-4">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Settings list"
          className="inline-flex h-[44px] min-h-[44px] w-auto items-center justify-center gap-2 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-[18px] text-[14px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] active:bg-[var(--clipmax-surface-secondary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
        >
          <ArrowLeft
            className="h-[17px] w-[17px] shrink-0 text-[var(--clipmax-fg-primary)]"
            strokeWidth={2}
            aria-hidden="true"
          />
          <span>Back</span>
        </button>
      </footer>
    </div>
  );
}
