import { ArrowLeft } from 'lucide-react';
import { IconButton } from '../ui';

export interface SettingsHeaderProps {
  onClose: () => void;
}

export function SettingsHeader({ onClose }: SettingsHeaderProps) {
  return (
    <header className="grid shrink-0 grid-cols-[44px_1fr_44px] items-center px-4 pt-4 pb-3">
      <IconButton
        surface="primary"
        label="Close Settings"
        onClick={onClose}
        className="circle-control h-11 w-11 min-h-[44px] min-w-[44px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)]"
      >
        <ArrowLeft
          className="h-5 w-5 text-[var(--clipmax-fg-primary)]"
          strokeWidth={2}
        />
      </IconButton>

      <h1 className="truncate text-center text-[18px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
        Settings
      </h1>

      <div aria-hidden="true" className="h-11 w-11" />
    </header>
  );
}
