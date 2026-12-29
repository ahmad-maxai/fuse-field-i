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
    return <Eye className="h-[14px] w-[14px] shrink-0" strokeWidth={1.85} aria-hidden="true" />;
  }
  if (id === 'contact') {
    return <Users className="h-[14px] w-[14px] shrink-0" strokeWidth={1.85} aria-hidden="true" />;
  }
  if (id === 'photo') {
    return <Camera className="h-[14px] w-[14px] shrink-0" strokeWidth={1.85} aria-hidden="true" />;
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
      className="flex min-h-0 flex-1 flex-col overflow-hidden text-[var(--clipmax-fg-primary)]"
    >
      {/* Header — Back button, centred Pins title, recorded count subtitle */}
      <header className="grid shrink-0 grid-cols-[44px_1fr_44px] items-center px-3.5 pt-3 pb-2.5">
        <button
          type="button"
          data-testid="pins-back"
          aria-label="Back to Analytics"
          onClick={onBack}
          className="circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </button>

        <div className="flex min-w-0 flex-col items-center text-center">
          <h1 className="truncate text-[18px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
            Pins
          </h1>
          <p className="font-mono-tabular mt-0.5 truncate text-[12px] font-normal leading-tight text-[var(--clipmax-fg-muted)]">
            {countLabel}
          </p>
        </div>

        <span aria-hidden="true" className="h-[44px] w-[44px] shrink-0" />
      </header>

      {/* Fixed Search & Category Filter Bar */}
      <div className="flex shrink-0 flex-col gap-2.5 px-3.5 pb-2.5">
        <label className="relative flex h-[44px] w-full items-center">
          <Search
            className="pointer-events-none absolute left-3.5 h-[18px] w-[18px] text-[var(--clipmax-fg-muted)]"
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
            className="h-full w-full rounded-[14px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-field-surface)] pl-10 pr-10 text-[14px] text-[var(--clipmax-fg-primary)] placeholder:text-[var(--clipmax-fg-muted)] transition-colors duration-150 focus:border-[var(--clipmax-border-control)] focus:bg-[var(--clipmax-field-surface-focus)] focus:outline-none"
          />
          {searchQuery ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
              className="circle-control absolute right-1.5 flex h-8 w-8 items-center justify-center text-[var(--clipmax-fg-muted)] transition-colors hover:bg-[var(--clipmax-surface-secondary)] hover:text-[var(--clipmax-fg-primary)]"
            >
              <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
        </label>

        {/* Horizontal Category Filter Bar */}
        <div
          role="group"
          aria-label="Filter recorded pins by category"
          className="clipmax-scroll -mx-3.5 flex flex-nowrap items-center gap-2 overflow-x-auto px-3.5 pb-0.5"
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
                className={`inline-flex h-[36px] min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                  isSelected
                    ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                    : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-muted)] hover:bg-[var(--clipmax-surface-primary-hover)] hover:text-[var(--clipmax-fg-primary)]'
                }`}
              >
                <FilterChipIcon id={option.id} />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Vertically Scrollable Recorded Pins List */}
      <div
        data-pins-list
        className="clipmax-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-x-hidden overflow-y-auto px-3.5 pt-0.5 pb-3"
      >
        {filteredPins.length > 0 ? (
          filteredPins.map((pin) => {
            const isExpanded = expandedPinId === pin.id;
            return (
              <article
                key={pin.id}
                className={`squircle-card overflow-hidden border transition-colors duration-150 ${
                  isExpanded
                    ? 'border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-secondary-soft)]'
                    : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] hover:bg-[var(--clipmax-surface-primary-hover)]'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() =>
                    setExpandedPinId((prev) => (prev === pin.id ? null : pin.id))
                  }
                  className="flex w-full items-start gap-3 px-3.5 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  {/* Leading circular pin marker */}
                  <div
                    aria-hidden="true"
                    className="circle-control mt-0.5 flex h-[40px] w-[40px] shrink-0 items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-primary)]"
                  >
                    <MapPin className="h-[18px] w-[18px]" strokeWidth={1.9} />
                  </div>

                  {/* Title, description, and unboxed metadata row */}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <h2 className="truncate text-[14.5px] font-semibold leading-snug text-[var(--clipmax-fg-primary)]">
                      {pin.title}
                    </h2>
                    <p className="line-clamp-2 text-[12.5px] leading-relaxed text-[var(--clipmax-fg-muted)]">
                      {pin.description}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] font-medium text-[var(--clipmax-fg-muted)]">
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                        <span className="font-mono-tabular">{pin.timestampLabel}</span>
                      </span>
                      <span
                        aria-hidden="true"
                        className="h-3 w-px bg-[var(--clipmax-border-subtle)]"
                      />
                      <span className="text-[var(--clipmax-fg-primary)] opacity-85">
                        {pin.categoryLabel}
                      </span>
                    </div>
                  </div>

                  {/* Trailing disclosure indicator */}
                  <ChevronRight
                    className={`mt-2.5 h-4 w-4 shrink-0 text-[var(--clipmax-fg-muted)] transition-transform duration-150 ${
                      isExpanded ? 'rotate-90 text-[var(--clipmax-fg-primary)]' : ''
                    }`}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </button>

                {isExpanded ? (
                  <div className="border-t border-[var(--clipmax-border-subtle)] px-3.5 py-2.5 text-[12px] leading-relaxed text-[var(--clipmax-fg-muted)]">
                    Illustrative preview record. Live GPS coordinates, pin editing,
                    and deferred attachments are not connected in this stage.
                  </div>
                ) : null}
              </article>
            );
          })
        ) : (
          <div className="squircle-card flex flex-col items-center justify-center gap-2 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-5 py-8 text-center">
            <MapPin
              className="h-6 w-6 text-[var(--clipmax-fg-muted)]"
              strokeWidth={1.7}
              aria-hidden="true"
            />
            <p className="text-[14px] font-semibold text-[var(--clipmax-fg-primary)]">
              No matching pins
            </p>
            <p className="text-[12.5px] leading-relaxed text-[var(--clipmax-fg-muted)]">
              Try a different search term or reset the category filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveCategory('all');
              }}
              className="mt-1 inline-flex min-h-[36px] items-center rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-floating)] px-4 text-[12.5px] font-medium text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)]"
            >
              Reset filters
            </button>
          </div>
        )}

        {/* Quiet honest preview notice (attachments intentionally excluded per scope) */}
        <p className="pt-1 text-center text-[11px] leading-snug text-[var(--clipmax-fg-subtle)]">
          Illustrative preview records · Attachments are deferred to a later phase
        </p>
      </div>
    </div>
  );
}
