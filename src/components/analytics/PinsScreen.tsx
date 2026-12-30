import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronRight,
  Clock,
  Eye,
  Hash,
  Loader2,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  formatCoordinates,
  getFieldPinKindLabel,
  type FieldPinRecord,
} from '../../services/fieldPins';
import {
  formatSessionDateTimeLabel,
  type SessionRecord,
} from '../../services/sessionLifecycle';

type PinsFilterId =
  | 'all'
  | 'waypoint'
  | 'observation'
  | 'quick-capture'
  | 'pu'
  | 'contact'
  | 'photo';

const PINS_FILTER_OPTIONS: ReadonlyArray<{ id: PinsFilterId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'waypoint', label: 'Waypoint' },
  { id: 'observation', label: 'Observation' },
  { id: 'quick-capture', label: 'Quick Capture' },
  { id: 'pu', label: 'P.U.' },
  { id: 'contact', label: 'Contact' },
  { id: 'photo', label: 'Photo' },
];

export interface PinsScreenProps {
  pins: readonly FieldPinRecord[];
  sessions: readonly SessionRecord[];
  isLoaded: boolean;
  storageError: string | null;
  getPhotoDataUrl: (photoId: string) => Promise<string | null>;
  onBack: () => void;
  onViewPinOnMap: (pin: FieldPinRecord) => void;
  onOpenCreatePin: () => void;
  onRetryLoad?: () => void;
}

function FilterChipIcon({ id }: { id: PinsFilterId }) {
  if (id === 'waypoint') {
    return (
      <MapPin className="h-[13px] w-[13px] shrink-0" strokeWidth={1.85} aria-hidden="true" />
    );
  }
  if (id === 'observation') {
    return (
      <Eye className="h-[13.5px] w-[13.5px] shrink-0" strokeWidth={1.85} aria-hidden="true" />
    );
  }
  if (id === 'quick-capture' || id === 'photo') {
    return (
      <Camera className="h-[13.5px] w-[13.5px] shrink-0" strokeWidth={1.85} aria-hidden="true" />
    );
  }
  if (id === 'pu') {
    return (
      <Hash className="h-[13px] w-[13px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
    );
  }
  if (id === 'contact') {
    return (
      <Users className="h-[13.5px] w-[13.5px] shrink-0" strokeWidth={1.85} aria-hidden="true" />
    );
  }
  return null;
}

function PinKindIcon({ kind }: { kind: FieldPinRecord['kind'] }) {
  if (kind === 'waypoint') {
    return <MapPin className="h-[18px] w-[18px]" strokeWidth={1.8} />;
  }
  if (kind === 'quick-capture') {
    return <Camera className="h-[18px] w-[18px]" strokeWidth={1.8} />;
  }
  return <Eye className="h-[18px] w-[18px]" strokeWidth={1.8} />;
}

function ExpandedPinPhoto({
  photoId,
  title,
  getPhotoDataUrl,
}: {
  photoId: string;
  title: string;
  getPhotoDataUrl: (photoId: string) => Promise<string | null>;
}) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setPhotoUrl(null);
    void getPhotoDataUrl(photoId).then((url) => {
      if (!active) return;
      setPhotoUrl(url);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [getPhotoDataUrl, photoId]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-2 text-[11.5px] text-[var(--clipmax-fg-muted)]">
        <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
        <span>Loading saved photo…</span>
      </div>
    );
  }

  if (!photoUrl) {
    return (
      <p className="text-[11.5px] text-[var(--clipmax-fg-subtle)]">
        Photo file is unavailable on this device.
      </p>
    );
  }

  return (
    <div className="squircle-card overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)]">
      <img
        src={photoUrl}
        alt={`Photograph for ${title}`}
        className="max-h-[200px] w-full object-contain"
      />
    </div>
  );
}

export function PinsScreen({
  pins,
  sessions,
  isLoaded,
  storageError,
  getPhotoDataUrl,
  onBack,
  onViewPinOnMap,
  onOpenCreatePin,
  onRetryLoad,
}: PinsScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<PinsFilterId>('all');
  const [expandedPinId, setExpandedPinId] = useState<string | null>(null);

  const sessionTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const session of sessions) {
      map.set(session.id, session.title);
    }
    return map;
  }, [sessions]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredPins = useMemo(() => {
    return pins.filter((pin) => {
      if (activeFilter === 'waypoint' && pin.kind !== 'waypoint') return false;
      if (activeFilter === 'observation' && pin.kind !== 'observation') return false;
      if (activeFilter === 'quick-capture' && pin.kind !== 'quick-capture') return false;
      if (activeFilter === 'pu' && pin.potentialUsers === null) return false;
      if (activeFilter === 'contact' && !pin.contact) return false;
      if (activeFilter === 'photo' && !pin.photo) return false;

      if (!normalizedQuery) return true;
      const sessionTitle = pin.sessionId
        ? (sessionTitleById.get(pin.sessionId) ?? '')
        : 'standalone';
      const coordsLabel = formatCoordinates(pin.latitude, pin.longitude).toLowerCase();
      const kindLabel = getFieldPinKindLabel(pin.kind).toLowerCase();
      const puLabel =
        pin.potentialUsers !== null
          ? `p.u. potential users ${pin.potentialUsers}`
          : '';

      return (
        pin.title.toLowerCase().includes(normalizedQuery) ||
        (pin.note?.toLowerCase().includes(normalizedQuery) ?? false) ||
        (pin.contact?.name.toLowerCase().includes(normalizedQuery) ?? false) ||
        (pin.contact?.phone.toLowerCase().includes(normalizedQuery) ?? false) ||
        (pin.contact?.details?.toLowerCase().includes(normalizedQuery) ?? false) ||
        sessionTitle.toLowerCase().includes(normalizedQuery) ||
        coordsLabel.includes(normalizedQuery) ||
        kindLabel.includes(normalizedQuery) ||
        puLabel.includes(normalizedQuery)
      );
    });
  }, [activeFilter, normalizedQuery, pins, sessionTitleById]);

  const countLabel = !isLoaded
    ? 'Loading saved pins…'
    : pins.length === 0
      ? 'No saved pins'
      : normalizedQuery || activeFilter !== 'all'
        ? `${filteredPins.length} of ${pins.length} saved pins`
        : `${pins.length} saved ${pins.length === 1 ? 'pin' : 'pins'}`;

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

        <button
          type="button"
          data-testid="pins-add-btn"
          aria-label="Add waypoint or observation"
          onClick={onOpenCreatePin}
          className="circle-control flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
        >
          <Plus className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </button>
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
            placeholder="Search pins, notes, contacts, or coordinates"
            aria-label="Search saved pins"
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

        {/* Horizontal Filter Strip */}
        <div
          role="group"
          aria-label="Filter saved pins"
          className="clipmax-scroll -mx-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-4"
        >
          {PINS_FILTER_OPTIONS.map((option) => {
            const isSelected = activeFilter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                data-testid={`pins-filter-${option.id}`}
                aria-pressed={isSelected}
                onClick={() => setActiveFilter(option.id)}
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

      {/* Scrollable Saved Pins List */}
      <div
        data-pins-list
        className="clipmax-scroll flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto"
      >
        {storageError ? (
          <div
            role="alert"
            className="m-4 flex shrink-0 flex-col items-start gap-2 rounded-[16px] border border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-primary)] px-4 py-3 text-[12.5px] text-[var(--clipmax-fg-primary)]"
          >
            <p className="leading-snug">{storageError}</p>
            {onRetryLoad ? (
              <button
                type="button"
                onClick={onRetryLoad}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] px-3.5 text-[12px] font-medium hover:bg-[var(--clipmax-surface-secondary)]"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Retry</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {!isLoaded ? (
          <div className="flex flex-1 items-center justify-center gap-2 p-8 text-[13px] text-[var(--clipmax-fg-muted)]">
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
            <span>Loading saved field pins…</span>
          </div>
        ) : filteredPins.length > 0 ? (
          <div className="flex shrink-0 flex-col divide-y divide-[var(--clipmax-border-subtle)] border-b border-[var(--clipmax-border-subtle)]">
            {filteredPins.map((pin) => {
              const isExpanded = expandedPinId === pin.id;
              const sessionLabel = pin.sessionId
                ? (sessionTitleById.get(pin.sessionId) ?? 'Linked session')
                : 'Standalone';
              const summaryText =
                pin.note ??
                (pin.contact
                  ? [pin.contact.name, pin.contact.phone].filter(Boolean).join(' · ')
                  : null) ??
                formatCoordinates(pin.latitude, pin.longitude);

              return (
                <article
                  key={pin.id}
                  data-testid={`pin-row-${pin.id}`}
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
                      setExpandedPinId((prev) => (prev === pin.id ? null : pin.id))
                    }
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors duration-150 active:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] min-[375px]:gap-3.5 min-[375px]:px-5"
                  >
                    <span
                      aria-hidden="true"
                      className="squircle-row mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)]"
                    >
                      <PinKindIcon kind={pin.kind} />
                    </span>

                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <h2 className="truncate text-[14.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[15px]">
                        {pin.title}
                      </h2>
                      <p className="line-clamp-2 text-[12px] font-normal leading-[1.4] text-[var(--clipmax-fg-muted)] min-[412px]:text-[12.5px]">
                        {summaryText}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] font-normal leading-tight text-[var(--clipmax-fg-muted)]">
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          <Clock className="h-3 w-3 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                          <span className="font-mono-tabular">
                            {formatSessionDateTimeLabel(pin.createdAt)}
                          </span>
                        </span>
                        <span aria-hidden="true" className="h-3 w-px bg-[var(--clipmax-border-subtle)]" />
                        <span className="font-medium text-[var(--clipmax-fg-primary)] opacity-85">
                          {getFieldPinKindLabel(pin.kind)}
                        </span>
                        {pin.potentialUsers !== null ? (
                          <>
                            <span aria-hidden="true" className="h-3 w-px bg-[var(--clipmax-border-subtle)]" />
                            <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                              P.U. {pin.potentialUsers}
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden="true" className="h-3 w-px bg-[var(--clipmax-border-subtle)]" />
                        <span className="truncate max-w-[140px]">{sessionLabel}</span>
                      </div>
                    </div>

                    <ChevronRight
                      className={`mt-2 h-4 w-4 shrink-0 text-[var(--clipmax-fg-muted)] transition-transform duration-150 ${
                        isExpanded ? 'rotate-90 text-[var(--clipmax-fg-primary)]' : ''
                      }`}
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  </button>

                  {isExpanded ? (
                    <div className="flex flex-col gap-2.5 border-t border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)]/45 px-4 py-3 pl-[64px] text-[12px] leading-relaxed text-[var(--clipmax-fg-muted)] min-[375px]:px-5 min-[375px]:pl-[70px]">
                      <p className="font-mono-tabular text-[11.5px] text-[var(--clipmax-fg-primary)]">
                        {formatCoordinates(pin.latitude, pin.longitude)}
                        {pin.accuracyMeters !== null
                          ? ` · ±${Math.round(pin.accuracyMeters)} m`
                          : ''}
                      </p>

                      {pin.note ? (
                        <p className="whitespace-pre-wrap text-[12.5px] text-[var(--clipmax-fg-primary)]">
                          {pin.note}
                        </p>
                      ) : null}

                      {pin.contact ? (
                        <div className="squircle-card flex flex-col gap-0.5 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3 py-2">
                          <p className="flex items-center gap-1.5 font-medium text-[var(--clipmax-fg-primary)]">
                            <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
                            <span>{pin.contact.name || 'Unnamed contact'}</span>
                          </p>
                          {pin.contact.phone ? (
                            <p className="font-mono-tabular flex items-center gap-1.5 text-[11.5px] text-[var(--clipmax-fg-muted)]">
                              <Phone className="h-3 w-3 shrink-0" strokeWidth={1.85} />
                              <span>{pin.contact.phone}</span>
                            </p>
                          ) : null}
                          {pin.contact.details ? (
                            <p className="text-[11.5px] text-[var(--clipmax-fg-muted)]">
                              {pin.contact.details}
                            </p>
                          ) : null}
                        </div>
                      ) : null}

                      {pin.potentialUsers !== null ? (
                        <div className="squircle-card flex items-baseline justify-between gap-2 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3 py-2">
                          <div className="min-w-0">
                            <p className="text-[11.5px] font-medium text-[var(--clipmax-fg-primary)]">
                              P.U. — Potential Users
                            </p>
                            <p className="text-[10.5px] text-[var(--clipmax-fg-subtle)]">
                              Estimated count (not confirmed users)
                            </p>
                          </div>
                          <span className="font-mono-tabular text-[16px] font-semibold text-[var(--clipmax-fg-primary)]">
                            {pin.potentialUsers}
                          </span>
                        </div>
                      ) : null}

                      {pin.photo?.photoId ? (
                        <ExpandedPinPhoto
                          photoId={pin.photo.photoId}
                          title={pin.title}
                          getPhotoDataUrl={getPhotoDataUrl}
                        />
                      ) : null}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <span className="text-[11px] text-[var(--clipmax-fg-subtle)]">
                          {pin.locationSource === 'map-pick'
                            ? 'Picked on map'
                            : 'Device GPS'}{' '}
                          · Stored locally
                        </span>
                        <button
                          type="button"
                          onClick={() => onViewPinOnMap(pin)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-3.5 text-[12px] font-medium text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)]"
                        >
                          <MapPin className="h-3.5 w-3.5" strokeWidth={1.9} />
                          <span>View on Map</span>
                        </button>
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : pins.length === 0 ? (
          <div className="m-4 flex shrink-0 flex-col items-center justify-center gap-2.5 rounded-[16px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-5 py-8 text-center">
            <MapPin
              className="h-6 w-6 text-[var(--clipmax-fg-muted)]"
              strokeWidth={1.7}
              aria-hidden="true"
            />
            <p className="text-[14.5px] font-medium text-[var(--clipmax-fg-primary)]">
              No saved pins yet
            </p>
            <p className="max-w-[260px] text-[12px] leading-relaxed text-[var(--clipmax-fg-muted)]">
              Record a waypoint, field observation, or Quick Capture to save it offline on this device.
            </p>
            <button
              type="button"
              onClick={onOpenCreatePin}
              className="mt-1 inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] px-4 text-[12.5px] font-semibold text-[var(--clipmax-cta-inverted-fg)] transition-colors hover:bg-[var(--clipmax-cta-inverted-bg-hover)]"
            >
              <Plus className="h-4 w-4" strokeWidth={2.1} />
              <span>Add Waypoint or Observation</span>
            </button>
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
              Try a different search term or reset the filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveFilter('all');
              }}
              className="mt-1 inline-flex min-h-[34px] items-center rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-floating)] px-4 text-[12px] font-medium text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)]"
            >
              Reset filters
            </button>
          </div>
        )}

        <p className="shrink-0 px-4 py-3 text-center text-[11px] font-normal leading-snug text-[var(--clipmax-fg-subtle)]">
          Stored locally on device · Not synced
        </p>
      </div>
    </div>
  );
}
