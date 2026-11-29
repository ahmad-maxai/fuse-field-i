import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

export interface SettingsInfoRowProps {
  label: string;
  description?: string;
  value?: string;
  monoValue?: boolean;
}

export function SettingsInfoRow({
  label,
  description,
  value,
  monoValue = false,
}: SettingsInfoRowProps) {
  return (
    <div className="flex min-h-[52px] items-start justify-between gap-3 px-4 py-3 text-[var(--clipmax-fg-primary)]">
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[14px]">
          {label}
        </p>
        {description ? (
          <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)] min-[375px]:text-[12px]">
            {description}
          </p>
        ) : null}
      </div>
      {value ? (
        <span
          className={`shrink-0 text-right text-[12px] leading-snug text-[var(--clipmax-fg-muted)] ${
            monoValue ? 'font-mono-tabular' : ''
          }`}
        >
          {value}
        </span>
      ) : null}
    </div>
  );
}

export interface SettingsToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}

export function SettingsToggleRow({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}: SettingsToggleRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] active:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[14px]">
          {label}
        </span>
        {description ? (
          <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)] min-[375px]:text-[12px]">
            {description}
          </span>
        ) : null}
      </span>

      <span
        aria-hidden="true"
        className={`relative inline-flex h-[26px] w-[46px] shrink-0 items-center rounded-full border transition-colors duration-150 ${
          checked
            ? 'border-[var(--clipmax-fg-primary)] bg-[var(--clipmax-fg-primary)]'
            : 'border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-secondary)]'
        }`}
      >
        <span
          className={`inline-block h-[18px] w-[18px] rounded-full transition-transform duration-150 ${
            checked
              ? 'translate-x-[23px] bg-[var(--clipmax-bg-main)]'
              : 'translate-x-[3px] bg-[var(--clipmax-fg-primary)]'
          }`}
        />
      </span>
    </button>
  );
}

export interface SettingsActionRowProps {
  label: string;
  description?: string;
  actionLabel?: string;
  feedback?: string | null;
  onAction: () => void;
}

export function SettingsActionRow({
  label,
  description,
  actionLabel,
  feedback,
  onAction,
}: SettingsActionRowProps) {
  return (
    <button
      type="button"
      onClick={onAction}
      className="flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] active:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[14px]">
          {label}
        </span>
        {description ? (
          <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)] min-[375px]:text-[12px]">
            {description}
          </span>
        ) : null}
        {feedback ? (
          <span className="mt-1 block text-[11.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)]">
            {feedback}
          </span>
        ) : null}
      </span>

      <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-[var(--clipmax-fg-muted)]">
        {actionLabel ? <span>{actionLabel}</span> : null}
        <ChevronRight className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
      </span>
    </button>
  );
}

export interface SettingsExpandableRowProps {
  label: string;
  summary?: string;
  defaultExpanded?: boolean;
  children: ReactNode;
}

export function SettingsExpandableRow({
  label,
  summary,
  defaultExpanded = false,
  children,
}: SettingsExpandableRowProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] active:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[14px]">
            {label}
          </span>
          {summary ? (
            <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)] min-[375px]:text-[12px]">
              {summary}
            </span>
          ) : null}
        </span>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--clipmax-fg-muted)] transition-transform duration-150 ${
            expanded ? 'rotate-180' : 'rotate-0'
          }`}
          strokeWidth={1.9}
          aria-hidden="true"
        />
      </button>

      {expanded ? (
        <div className="border-t border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-4 py-3 text-[12px] leading-relaxed text-[var(--clipmax-fg-muted)]">
          {children}
        </div>
      ) : null}
    </div>
  );
}

export interface SettingsNoteProps {
  children: ReactNode;
}

export function SettingsPrototypeNote({ children }: SettingsNoteProps) {
  return (
    <p className="px-1 text-[11.5px] leading-relaxed text-[var(--clipmax-fg-muted)]">
      {children}
    </p>
  );
}
