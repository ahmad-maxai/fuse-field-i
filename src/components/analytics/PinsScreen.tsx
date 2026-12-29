import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronRight,
  Clock,
  Eye,
  MapPin,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  PINS_FILTER_OPTIONS,
  PINS_PREVIEW_RECORDS,
  type PinCategoryFilterId,
} from '../../data/analyticsVisualFixtures';

export interface PinsScreenProps {
  onBack: () => void;
}

function FilterChipIcon({ id }: { id: PinCategoryFilterId }) {
  if (id === 'observation') {
    return (
      <Eye
        className="h-[13.5px] w-[13.5px] shrink-0"
        strokeWidth={1.85}
        aria-hidden="true"
      />
    );
  }
  if (id === 'contact') {
    return (
      <Users
        className="h-[13.5px] w-[13.5px] shrink-0"
        strokeWidth={1.85}
        aria-hidden="true"
      />
    );
  }
  if (id === 'photo') {
    return (
      <Camera
        className="h-[13.5px] w-[13.5px] shrink-0"
        strokeWidth={1.85}
        aria-hidden="true"
      />
    );
  }
  return null;
}

export function PinsScreen({ onBack }: PinsScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] =
    useState<PinCategoryFilterId>('all');
  const [expandedPinId, setExpandedPinId] = useState<string | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredPins = useMemo(() => {
    return PINS_PREVIEW_RECORDS.filter((pin) => {
      if (activeCategory !== 'all' && pin.category !== activeCategory) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        pin.title.toLowerCase().includes(normalizedQuery) ||
        pin.description.toLowerCase().includes(normalizedQuery) ||
        pin.categoryLabel.toLowerCase().includes(normalizedQuery) ||
        pin.timestampLabel.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [activeCategory, normalizedQuery]);

  const countLabel =
    normalizedQuery || activeCategory !== 'all'
      ? `${filteredPins.length} of ${PINS_PREVIEW_RECORDS.length} preview records`
      : `${PINS_PREVIEW_RECORDS.length} preview records`;

  return (
    <div
      data-pins-screen
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-primary)]"
    >
      {/* Header aligned directly with SettingsHeader */}
      <header className="grid shrink-0 grid-cols-[44px_1fr_44px] items-center border-b border-[var(--clipmax-border-subtle)] px-4 pt-3 pb-2.5">
        <button
          type="button"
          data-testid="pins-back"
          aria-label="Back to Analytics"
          onClick={onBack}
          className="circle-control flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </button>

        <div className="flex min-w-0 flex-col items-center text-center">
          <h1 className="truncate text-[18px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
            Pins
          </h1>
          <p className="mt-0.5 truncate text-[12px] font-normal leading-tight text-[var(--clipmax-fg-muted)]">
            {countLabel}
          </p>
        </div>

        <span aria-hidden="true" className="h-11 w-11 shrink-0" />
      </header>

      {/* Compact Search & Neutral Filter Bar matching FIELD-I control styling */}
      <div className="flex shrink-0 flex-col gap-2 border-b border-[var(--clipmax-border-subtle)] px-4 py-2.5">
        <label className="relative flex h-[40px] w-full items-center">
          <Search
            className="pointer-events-none absolute left-3 h-[16px] w-[16px] text-[var(--clipmax-fg-muted)]"
            strokeWidth={1.85}
            aria-hidden="true"
          />
          <input
            type="search"
            data-testid="pins-search-input"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search recorded pins"
            aria-label="Search recorded pins"
            className="squircle-row h-full w-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] pl-9 pr-9 text-[13.5px] font-normal text-[var(--clipmax-fg-primary)] placeholder:text-[var(--clipmax-fg-muted)] transition-colors duration-150 focus:border-[var(--clipmax-border-control)] focus:bg-[var(--clipmax-surface-primary)] focus:outline-none"
          />
          {searchQuery ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
              className="circle-control absolute right-1 flex h-8 w-8 items-center justify-center text-[var(--clipmax-fg-muted)] transition-colors hover:bg-[var(--clipmax-surface-secondary)] hover:text-[var(--clipmax-fg-primary)]"
            >
              <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
        </label>

        {/* Horizontal Category Filter Strip */}
        <div
          role="group"
          aria-label="Filter recorded pins by category"
          className="clipmax-scroll -mx-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-4"
        >
          {PINS_FILTER_OPTIONS.map((option) => {
            const isSelected = activeCategory === option.id;
            return (
              <button
                key={option.id}
                type="button"
                data-testid={`pins-filter-${option.id}`}
                aria-pressed={isSelected}
                onClick={() => setActiveCategory(option.id)}
                className={`inline-flex h-[32px] min-h-[32px] shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 text-[12px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                  isSelected
                    ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                    : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-muted)] hover:bg-[var(--clipmax-surface-secondary)] hover:text-[var(--clipmax-fg-primary)]'
                }`}
              >
                <FilterChipIcon id={option.id} />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Recorded Pins List — crisp Settings-aligned rows with shrink-0 so nothing clips */}
      <div
        data-pins-list
        className="clipmax-scroll flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto"
      >
        {filteredPins.length > 0 ? (
          <div className="flex shrink-0 flex-col divide-y divide-[var(--clipmax-border-subtle)] border-b border-[var(--clipmax-border-subtle)]">
            {filteredPins.map((pin) => {
              const isExpanded = expandedPinId === pin.id;
              return (
                <article
                  key={pin.id}
                  className={`shrink-0 transition-colors duration-150 ${
                    isExpanded
                      ? 'bg-[var(--clipmax-surface-primary)]'
                      : 'bg-transparent hover:bg-[var(--clipmax-surface-primary-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedPinId((prev) =>
                        prev === pin.id ? null : pin.id,
                      )
                    }
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors duration-150 active:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] min-[375px]:gap-3.5 min-[375px]:px-5"
                  >
                    {/* Compact leading pin icon container matching FIELD-I proportions */}
                    <span
                      aria-hidden="true"
                      className="squircle-row mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)]"
                    >
                      <MapPin className="h-[18px] w-[18px]" strokeWidth={1.8} />
                    </span>

                    {/* Title, full readable description, and unboxed metadata row */}
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <h2 className="text-[14.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[15px]">
                        {pin.title}
                      </h2>
                      <p className="line-clamp-2 text-[12px] font-normal leading-[1.4] text-[var(--clipmax-fg-muted)] min-[412px]:text-[12.5px]">
                        {pin.description}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] font-normal leading-tight text-[var(--clipmax-fg-muted)]">
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          <Clock
                            className="h-3 w-3 shrink-0"
                            strokeWidth={1.85}
                            aria-hidden="true"
                          />
                          <span className="tabular-nums">{pin.timestampLabel}</span>
                        </span>
                        <span
                          aria-hidden="true"
                          className="h-3 w-px bg-[var(--clipmax-border-subtle)]"
                        />
                        <span className="font-medium text-[var(--clipmax-fg-primary)] opacity-80">
                          {pin.categoryLabel}
                        </span>
                      </div>
                    </div>

                    {/* Trailing disclosure chevron */}
                    <ChevronRight
                      className={`mt-2 h-4 w-4 shrink-0 text-[var(--clipmax-fg-muted)] transition-transform duration-150 ${
                        isExpanded
                          ? 'rotate-90 text-[var(--clipmax-fg-primary)]'
                          : ''
                      }`}
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  </button>

                  {isExpanded ? (
                    <div className="border-t border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)]/45 px-4 py-2.5 pl-[64px] text-[12px] leading-relaxed text-[var(--clipmax-fg-muted)] min-[375px]:px-5 min-[375px]:pl-[70px]">
                      Illustrative preview record. Live GPS coordinates, pin
                      editing, and deferred attachments are not connected in this
                      stage.
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="m-4 flex shrink-0 flex-col items-center justify-center gap-2 rounded-[16px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-5 py-7 text-center">
            <MapPin
              className="h-6 w-6 text-[var(--clipmax-fg-muted)]"
              strokeWidth={1.7}
              aria-hidden="true"
            />
            <p className="text-[14px] font-medium text-[var(--clipmax-fg-primary)]">
              No matching pins
            </p>
            <p className="text-[12px] leading-relaxed text-[var(--clipmax-fg-muted)]">
              Try a different search term or reset the category filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveCategory('all');
              }}
              className="mt-1 inline-flex min-h-[34px] items-center rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-floating)] px-4 text-[12px] font-medium text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)]"
            >
              Reset filters
            </button>
          </div>
        )}

        {/* Quiet honest preview notice (attachments deferred to a later phase) */}
        <p className="shrink-0 px-4 py-3 text-center text-[11px] font-normal leading-snug text-[var(--clipmax-fg-subtle)]">
          Illustrative preview records · Attachments are deferred to a later
          phase
        </p>
      </div>
    </div>
  );
}
