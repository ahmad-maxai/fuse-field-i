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
      {/* Fixed category header */}
      <header className="shrink-0 border-b border-[var(--clipmax-border-subtle)] px-5 pt-4 pb-3.5">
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

      {/* Independently scrollable category content area */}
      <div
        data-settings-detail-scroll="true"
        className="clipmax-scroll min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-6"
      >
        <div className="flex flex-col gap-5">{children}</div>
      </div>

      {/* Persistent, pinned horizontal oval/pill Back button */}
      <footer className="shrink-0 border-t border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] px-4 pt-3 pb-3.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Settings list"
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-6 py-2.5 text-[14px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] active:bg-[var(--clipmax-surface-secondary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
        >
          <ArrowLeft
            className="h-[18px] w-[18px] shrink-0 text-[var(--clipmax-fg-primary)]"
            strokeWidth={2}
            aria-hidden="true"
          />
          <span>Back</span>
        </button>
      </footer>
    </div>
  );
}
