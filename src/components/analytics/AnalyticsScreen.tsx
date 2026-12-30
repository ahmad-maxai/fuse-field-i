import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  CalendarCheck2,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  History,
  Map as MapIcon,
  MapPin,
  Route,
  TrendingUp,
  UserRound,
} from 'lucide-react';
import {
  ANALYTICS_TIME_RANGE_OPTIONS,
  formatAnalyticsDistance,
  type AnalyticsComputationResult,
  type AnalyticsTimeRange,
} from '../../services/analyticsEngine';
import {
  formatSessionDuration,
  getSessionDateGroupMeta,
  getSessionStatusLabel,
  type SessionRecord,
} from '../../services/sessionLifecycle';
import { FourCornerExpandIcon } from './FourCornerExpandIcon';

export interface AnalyticsScreenProps {
  analytics: AnalyticsComputationResult;
  allSessions: readonly SessionRecord[];
  timeRange: AnalyticsTimeRange;
  selectedSessionFilterId: string | 'all';
  nowMs: number;
  onChangeTimeRange: (range: AnalyticsTimeRange) => void;
  onChangeSessionFilterId: (sessionId: string | 'all') => void;
  onOpenAreaCovered: () => void;
  onOpenPins: () => void;
  onOpenSessionAnalytics: (sessionId: string) => void;
}

function MetricCardIcon({
  id,
}: {
  id: 'distance' | 'field-time' | 'sessions' | 'areas';
}) {
  switch (id) {
    case 'distance':
      return (
        <Route
          className="h-[18px] w-[18px] shrink-0"
          strokeWidth={1.85}
          aria-hidden="true"
        />
      );
    case 'field-time':
      return (
        <Clock
          className="h-[18px] w-[18px] shrink-0"
          strokeWidth={1.85}
          aria-hidden="true"
        />
      );
    case 'sessions':
      return (
        <CalendarCheck2
          className="h-[18px] w-[18px] shrink-0"
          strokeWidth={1.85}
          aria-hidden="true"
        />
      );
    case 'areas':
      return (
        <MapIcon
          className="h-[18px] w-[18px] shrink-0"
          strokeWidth={1.85}
          aria-hidden="true"
        />
      );
  }
}

export function AnalyticsScreen({
  analytics,
  allSessions,
  timeRange,
  selectedSessionFilterId,
  nowMs,
  onChangeTimeRange,
  onChangeSessionFilterId,
  onOpenAreaCovered,
  onOpenPins,
  onOpenSessionAnalytics,
}: AnalyticsScreenProps) {
  const [openMenu, setOpenMenu] = useState<'time' | 'more' | null>(null);
  const [activeBucketId, setActiveBucketId] = useState<string | null>(null);
  const filterStripRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        filterStripRef.current &&
        !filterStripRef.current.contains(event.target as Node)
      ) {
        setOpenMenu(null);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenMenu(null);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [openMenu]);

  // Clear stale bucket selection if range/filter changes
  useEffect(() => {
    if (
      activeBucketId &&
      !analytics.trendBuckets.some((b) => b.id === activeBucketId)
    ) {
      setActiveBucketId(null);
    }
  }, [activeBucketId, analytics.trendBuckets]);

  const activeTimeOption =
    ANALYTICS_TIME_RANGE_OPTIONS.find((opt) => opt.id === timeRange) ??
    ANALYTICS_TIME_RANGE_OPTIONS[0];

  const orderedAllSessions = [...allSessions].sort(
    (a, b) => (b.lastActiveAt ?? b.createdAt) - (a.lastActiveAt ?? a.createdAt),
  );

  // Featured quick session chip: selected session if filtered, otherwise latest persisted session
  const featuredSession =
    selectedSessionFilterId !== 'all'
      ? (orderedAllSessions.find((s) => s.id === selectedSessionFilterId) ??
        null)
      : (orderedAllSessions[0] ?? null);

  const performanceCards: ReadonlyArray<{
    id: 'distance' | 'field-time' | 'sessions' | 'areas';
    value: string;
    label: string;
  }> = [
    {
      id: 'distance',
      value: formatAnalyticsDistance(analytics.totalDistanceMeters),
      label: 'Distance Covered',
    },
    {
      id: 'field-time',
      value: formatSessionDuration(analytics.totalFieldTimeMs),
      label: 'Field Time',
    },
    {
      id: 'sessions',
      value: String(analytics.completedSessionsCount),
      label: 'Sessions Completed',
    },
    {
      id: 'areas',
      value: String(analytics.areasVisitedCount),
      label: 'Areas Covered',
    },
  ];

  const hasAnyTrendData = analytics.trendBuckets.some((b) => b.hasData);
  const selectedBucket =
    (activeBucketId
      ? analytics.trendBuckets.find((b) => b.id === activeBucketId)
      : null) ?? null;

  const hasActiveFilter =
    timeRange !== 'all-time' || selectedSessionFilterId !== 'all';

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* 1. Analytics Header */}
      <header className="shrink-0 px-4 pt-3.5 pb-1">
        <h1 className="truncate text-center text-[17.5px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
          Analytics
        </h1>
      </header>

      {/* Scrollable container with hidden scrollbars */}
      <div
        data-analytics-scroll
        className="clipmax-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-x-hidden overflow-y-auto px-3.5 pt-1 pb-3"
      >
        {/* 2. Sessions & Time filter strip */}
        <section
          ref={filterStripRef}
          aria-labelledby="analytics-sessions-heading"
          className="relative flex shrink-0 flex-col gap-1.5"
        >
          <h2
            id="analytics-sessions-heading"
            className="text-[14.5px] font-semibold leading-snug text-[var(--clipmax-fg-primary)]"
          >
            Sessions
          </h2>

          <div className="flex flex-wrap items-center gap-1.5 min-[375px]:gap-2">
            {/* Time range selector */}
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={openMenu === 'time'}
              onClick={() =>
                setOpenMenu((prev) => (prev === 'time' ? null : 'time'))
              }
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium whitespace-nowrap transition-colors min-[375px]:px-3 min-[375px]:text-[12.5px] ${
                timeRange !== 'all-time' || openMenu === 'time'
                  ? 'border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                  : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]'
              }`}
            >
              <Calendar
                className="h-3.5 w-3.5 shrink-0 text-[var(--clipmax-fg-primary)]"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span>{activeTimeOption.label}</span>
              <ChevronDown
                className="h-3.5 w-3.5 shrink-0 text-[var(--clipmax-fg-muted)]"
                strokeWidth={2}
                aria-hidden="true"
              />
            </button>

            {/* All sessions button */}
            <button
              type="button"
              aria-pressed={selectedSessionFilterId === 'all'}
              onClick={() => {
                onChangeSessionFilterId('all');
                setOpenMenu(null);
              }}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium whitespace-nowrap transition-colors min-[375px]:px-3 min-[375px]:text-[12.5px] ${
                selectedSessionFilterId === 'all'
                  ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                  : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]'
              }`}
            >
              <span>All</span>
            </button>

            {/* Quick session pill (featured/selected session) */}
            {featuredSession ? (
              <button
                type="button"
                aria-pressed={selectedSessionFilterId === featuredSession.id}
                onClick={() => {
                  onChangeSessionFilterId(
                    selectedSessionFilterId === featuredSession.id
                      ? 'all'
                      : featuredSession.id,
                  );
                  setOpenMenu(null);
                }}
                className={`inline-flex min-h-[34px] max-w-[110px] items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium whitespace-nowrap transition-colors min-[375px]:px-3 min-[375px]:text-[12.5px] ${
                  selectedSessionFilterId === featuredSession.id
                    ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                    : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]'
                }`}
              >
                <span className="truncate">{featuredSession.code}</span>
              </button>
            ) : null}

            {/* More sessions picker */}
            {orderedAllSessions.length > 0 ? (
              <div className="inline-flex items-center gap-1.5 min-[375px]:gap-2">
                <span
                  aria-hidden="true"
                  className="hidden h-4 w-px shrink-0 bg-[var(--clipmax-border-subtle)] min-[340px]:inline-block"
                />

                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={openMenu === 'more'}
                  onClick={() =>
                    setOpenMenu((prev) => (prev === 'more' ? null : 'more'))
                  }
                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-full border px-2 py-1 text-[12px] font-medium whitespace-nowrap transition-colors min-[375px]:px-2.5 min-[375px]:text-[12.5px] ${
                    openMenu === 'more'
                      ? 'border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                      : 'border-transparent text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-primary)]'
                  }`}
                >
                  <span>More</span>
                  <ChevronDown
                    className="h-3.5 w-3.5 shrink-0 text-[var(--clipmax-fg-muted)]"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </button>
              </div>
            ) : null}
          </div>

          {/* Time Range Popover */}
          {openMenu === 'time' ? (
            <div
              role="listbox"
              aria-label="Filter by time range"
              className="squircle-card absolute top-full left-0 z-30 mt-1.5 w-[184px] border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-floating-overlay)] p-1.5 shadow-[var(--clipmax-shadow-panel)]"
            >
              {ANALYTICS_TIME_RANGE_OPTIONS.map((option) => {
                const isSelected = option.id === timeRange;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChangeTimeRange(option.id);
                      setOpenMenu(null);
                    }}
                    className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[10px] px-2.5 text-left text-[12.5px] font-medium transition-colors ${
                      isSelected
                        ? 'bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                        : 'text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-primary)]'
                    }`}
                  >
                    <span>{option.label}</span>
                    {isSelected ? (
                      <Check
                        className="h-3.5 w-3.5 shrink-0"
                        strokeWidth={2.2}
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Session Picker Popover */}
          {openMenu === 'more' ? (
            <div
              role="listbox"
              aria-label="Select session filter"
              className="squircle-card clipmax-scroll absolute top-full right-0 z-30 mt-1.5 max-h-[220px] w-[248px] overflow-y-auto border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-floating-overlay)] p-1.5 shadow-[var(--clipmax-shadow-panel)]"
            >
              <button
                type="button"
                role="option"
                aria-selected={selectedSessionFilterId === 'all'}
                onClick={() => {
                  onChangeSessionFilterId('all');
                  setOpenMenu(null);
                }}
                className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[10px] px-2.5 text-left text-[12.5px] font-medium transition-colors ${
                  selectedSessionFilterId === 'all'
                    ? 'bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                    : 'text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-primary)]'
                }`}
              >
                <span>All sessions ({orderedAllSessions.length})</span>
                {selectedSessionFilterId === 'all' ? (
                  <Check
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={2.2}
                    aria-hidden="true"
                  />
                ) : null}
              </button>

              {orderedAllSessions.map((session) => {
                const isSelected = selectedSessionFilterId === session.id;
                const statusLabel = getSessionStatusLabel(
                  session.status,
                  session.interrupted,
                );
                return (
                  <button
                    key={session.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChangeSessionFilterId(session.id);
                      setOpenMenu(null);
                    }}
                    className={`mt-0.5 flex min-h-[42px] w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-1.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                        : 'text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-primary)]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-semibold leading-tight">
                        {session.title}
                      </p>
                      <p className="truncate text-[10.5px] text-[var(--clipmax-fg-muted)]">
                        {session.code} · {statusLabel}
                      </p>
                    </div>
                    {isSelected ? (
                      <Check
                        className="h-3.5 w-3.5 shrink-0"
                        strokeWidth={2.2}
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </section>

        {/* 3. Field Performance metrics (2x2 grid derived from local storage) */}
        <section aria-labelledby="analytics-performance-heading" className="shrink-0">
          <h2 id="analytics-performance-heading" className="sr-only">
            Field Performance
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {performanceCards.map((metric) => (
              <div
                key={metric.id}
                data-analytics-metric={metric.id}
                className="squircle-card flex h-[60px] items-center gap-2 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2.5 py-1.5 text-[var(--clipmax-fg-primary)] min-[360px]:gap-2.5"
              >
                <div className="shrink-0 text-[var(--clipmax-fg-primary)] [&>svg]:h-4 [&>svg]:w-4 min-[360px]:[&>svg]:h-[18px] min-[360px]:[&>svg]:w-[18px]">
                  <MetricCardIcon id={metric.id} />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-[1px]">
                  <span className="font-mono-tabular whitespace-nowrap text-[11.5px] font-semibold tracking-[-0.03em] leading-[1.15] text-[var(--clipmax-fg-primary)] min-[360px]:text-[13.5px] min-[360px]:tracking-[-0.015em] min-[375px]:text-[14.5px] min-[375px]:tracking-normal">
                    {metric.value}
                  </span>
                  <span className="truncate text-[10px] font-normal leading-[1.15] text-[var(--clipmax-fg-muted)] min-[375px]:text-[10.5px]">
                    {metric.label}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Activity Trend (real time-bucketed activity chart) */}
        <section aria-labelledby="analytics-trend-heading" className="flex shrink-0 flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp
                className="h-[17px] w-[17px] shrink-0 text-[var(--clipmax-fg-primary)]"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <h2
                id="analytics-trend-heading"
                className="text-[14.5px] font-semibold leading-snug text-[var(--clipmax-fg-primary)]"
              >
                Activity Trend
              </h2>
            </div>

            {selectedBucket ? (
              <span className="font-mono-tabular truncate text-[10.5px] font-medium text-[var(--clipmax-fg-muted)]">
                {selectedBucket.rangeLabel} ·{' '}
                {formatAnalyticsDistance(selectedBucket.distanceMeters)}
                {selectedBucket.pinCount > 0
                  ? ` · ${selectedBucket.pinCount} ${selectedBucket.pinCount === 1 ? 'pin' : 'pins'}`
                  : ''}
              </span>
            ) : hasAnyTrendData ? (
              <span className="font-mono-tabular truncate text-[10.5px] text-[var(--clipmax-fg-muted)]">
                {analytics.totalGpsSampleCount} GPS · {analytics.totalPinsCount} pins
              </span>
            ) : null}
          </div>

          <div
            aria-label="Field activity trend chart"
            className="squircle-card relative flex h-[115px] flex-col justify-end border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3 pt-2.5 pb-2"
          >
            {hasAnyTrendData ? (
              <>
                <div className="flex h-[74px] w-full items-end justify-between gap-1.5 border-b border-[var(--clipmax-border-subtle)] pb-0.5 min-[375px]:gap-2">
                  {analytics.trendBuckets.map((bucket) => {
                    const isSelected = activeBucketId === bucket.id;
                    return (
                      <button
                        key={bucket.id}
                        type="button"
                        aria-label={`${bucket.rangeLabel}: ${formatAnalyticsDistance(bucket.distanceMeters)}, ${bucket.pinCount} pins`}
                        aria-pressed={isSelected}
                        onClick={() =>
                          setActiveBucketId((prev) =>
                            prev === bucket.id ? null : bucket.id,
                          )
                        }
                        className="group flex h-full flex-1 cursor-pointer items-end focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
                      >
                        <div
                          style={{
                            height: bucket.hasData
                              ? `${bucket.heightPct}%`
                              : '3px',
                          }}
                          className={`w-full rounded-t-[4px] transition-colors ${
                            isSelected
                              ? 'bg-[var(--clipmax-fg-primary)]'
                              : bucket.hasData
                                ? 'bg-[var(--clipmax-fg-subtle)] group-hover:bg-[var(--clipmax-fg-primary)]'
                                : 'bg-[var(--clipmax-border-subtle)] opacity-60'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1 flex items-center justify-between gap-1 text-[9.5px] font-mono-tabular text-[var(--clipmax-fg-muted)]">
                  <span>{analytics.trendBuckets[0]?.label ?? ''}</span>
                  <span>
                    {analytics.trendBuckets[
                      Math.floor(analytics.trendBuckets.length / 2)
                    ]?.label ?? ''}
                  </span>
                  <span>
                    {analytics.trendBuckets[analytics.trendBuckets.length - 1]
                      ?.label ?? ''}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center text-center">
                <p className="text-[12px] font-medium text-[var(--clipmax-fg-muted)]">
                  No field activity recorded in this range
                </p>
                <p className="mt-0.5 text-[10.5px] text-[var(--clipmax-fg-subtle)]">
                  Start a session or drop a field pin to populate trends
                </p>
              </div>
            )}
          </div>
        </section>

        {/* 5. Geographic Intelligence */}
        <section aria-labelledby="analytics-geo-heading" className="flex shrink-0 flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <MapIcon
              className="h-[17px] w-[17px] shrink-0 text-[var(--clipmax-fg-primary)]"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <h2
              id="analytics-geo-heading"
              className="text-[14.5px] font-semibold leading-snug text-[var(--clipmax-fg-primary)]"
            >
              Geographic Intelligence
            </h2>
          </div>

          <div
            data-analytics-geo-scroller
            className="clipmax-scroll -mx-3.5 flex flex-nowrap items-stretch gap-2.5 overflow-x-auto overflow-y-hidden px-3.5 touch-pan-x snap-x snap-mandatory"
          >
            {/* 5A. Area Covered */}
            <button
              type="button"
              data-analytics-card="area-covered"
              aria-label={`Expand Area Covered: ${analytics.areasVisitedCount} areas, ${formatAnalyticsDistance(analytics.totalDistanceMeters)}`}
              onClick={onOpenAreaCovered}
              className="squircle-card group relative flex h-[116px] w-[57%] min-w-[174px] shrink-0 snap-start flex-col items-center justify-between overflow-hidden border border-[var(--clipmax-border-subtle)] px-2.5 pt-2 pb-2 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
            >
              <img
                src="/assets/map/satellite-base.jpg"
                alt="Satellite map preview for area covered"
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-black/35"
              />

              <span className="font-mono-tabular relative z-10 max-w-full truncate rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-medium text-[#F8F9FA]">
                {analytics.areasVisitedCount}{' '}
                {analytics.areasVisitedCount === 1 ? 'area' : 'areas'} ·{' '}
                {formatAnalyticsDistance(analytics.totalDistanceMeters)}
              </span>

              <div
                data-analytics-expand-target
                className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center text-[#F8F9FA] drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
              >
                <FourCornerExpandIcon className="h-8 w-8" />
              </div>

              <span className="relative z-10 text-[12.5px] font-semibold leading-none tracking-[0.01em] whitespace-nowrap text-[#FFFFFF] drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                Area Covered
              </span>
            </button>

            {/* 5B. Pins */}
            <button
              type="button"
              data-analytics-card="pins"
              aria-label={`Expand Pins: ${analytics.totalPinsCount} recorded`}
              onClick={onOpenPins}
              className="squircle-card group relative flex h-[116px] w-[57%] min-w-[174px] shrink-0 snap-start flex-col items-center justify-between overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2.5 pt-2 pb-2 text-center text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
            >
              <div
                aria-hidden="true"
                data-pins-bg-vectors
                className="pointer-events-none absolute inset-0 select-none text-[var(--clipmax-fg-primary)] opacity-[0.21]"
              >
                <MapPin
                  className="absolute top-2 left-3 h-6 w-6 -rotate-6"
                  strokeWidth={1.65}
                />
                <UserRound
                  className="absolute top-2 right-3 h-6 w-6 rotate-6"
                  strokeWidth={1.65}
                />
                <Camera
                  className="absolute bottom-5 left-3.5 h-6 w-6 rotate-6"
                  strokeWidth={1.65}
                />
                <MapPin
                  className="absolute right-3.5 bottom-5 h-5 w-5 -rotate-12"
                  strokeWidth={1.65}
                />
              </div>

              <span className="font-mono-tabular relative z-10 max-w-full truncate rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-2 py-0.5 text-[10px] font-medium text-[var(--clipmax-fg-muted)]">
                {analytics.totalPinsCount}{' '}
                {analytics.totalPinsCount === 1 ? 'pin' : 'pins'}
              </span>

              <div
                data-analytics-expand-target
                className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center text-[var(--clipmax-fg-primary)]"
              >
                <FourCornerExpandIcon className="h-8 w-8" />
              </div>

              <span className="relative z-10 text-[12.5px] font-semibold leading-none tracking-[0.01em] whitespace-nowrap text-[var(--clipmax-fg-primary)]">
                Pins
              </span>
            </button>

            <div aria-hidden="true" className="w-1 shrink-0" />
          </div>
        </section>

        {/* 6. Session Activity — real filtered session breakdown rows */}
        <section aria-labelledby="analytics-session-activity-heading" className="flex shrink-0 flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History
                className="h-[17px] w-[17px] shrink-0 text-[var(--clipmax-fg-primary)]"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <h2
                id="analytics-session-activity-heading"
                className="text-[14.5px] font-semibold leading-snug text-[var(--clipmax-fg-primary)]"
              >
                Session Activity
              </h2>
            </div>

            {analytics.sessionBreakdowns.length > 0 ? (
              <span className="font-mono-tabular text-[11px] font-medium text-[var(--clipmax-fg-muted)]">
                {analytics.sessionBreakdowns.length}{' '}
                {analytics.sessionBreakdowns.length === 1
                  ? 'session'
                  : 'sessions'}
              </span>
            ) : null}
          </div>

          {analytics.sessionBreakdowns.length === 0 ? (
            <div className="squircle-card flex flex-col items-center justify-center gap-1.5 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3 py-4 text-center">
              <p className="text-[12.5px] font-medium text-[var(--clipmax-fg-primary)]">
                {hasActiveFilter
                  ? 'No sessions match this filter'
                  : 'No recorded sessions yet'}
              </p>
              <p className="text-[11px] leading-snug text-[var(--clipmax-fg-muted)]">
                {hasActiveFilter
                  ? 'Adjust the time range or session filter to inspect earlier field records.'
                  : 'Create or start a session in the Sessions tab to record routes and telemetry.'}
              </p>
              {hasActiveFilter ? (
                <button
                  type="button"
                  onClick={() => {
                    onChangeTimeRange('all-time');
                    onChangeSessionFilterId('all');
                  }}
                  className="mt-1 inline-flex min-h-[34px] items-center justify-center rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-floating)] px-3 text-[11.5px] font-medium text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]"
                >
                  Reset filters
                </button>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {analytics.sessionBreakdowns.slice(0, 6).map((item) => {
                const activityTs = item.lastActivityAt ?? item.session.createdAt;
                const dateLabel = getSessionDateGroupMeta(
                  activityTs,
                  nowMs,
                ).label;
                const durationLabel = formatSessionDuration(item.durationMs);
                const distanceLabel = formatAnalyticsDistance(
                  item.distanceMeters,
                );
                const areasLabel = `${item.areasVisitedCount} ${
                  item.areasVisitedCount === 1 ? 'area' : 'areas'
                }`;

                return (
                  <div
                    key={item.session.id}
                    data-analytics-session-row={item.session.id}
                    className="squircle-card flex items-center justify-between gap-2 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2.5 py-2 min-[375px]:gap-2.5 min-[375px]:px-3"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2 min-[375px]:gap-2.5">
                      <div className="font-mono-tabular flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-secondary)] text-[12px] font-semibold text-[var(--clipmax-fg-primary)]">
                        {item.session.code}
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <p className="truncate text-[12.5px] font-semibold leading-tight text-[var(--clipmax-fg-primary)] min-[400px]:text-[13px]">
                          {dateLabel} ·{' '}
                          <span className="font-mono-tabular">
                            {durationLabel}
                          </span>
                        </p>
                        <p className="font-mono-tabular truncate text-[11px] font-normal leading-tight text-[var(--clipmax-fg-muted)] min-[400px]:text-[11.5px]">
                          {distanceLabel} · {areasLabel}
                          {item.pinCount > 0
                            ? ` · ${item.pinCount} ${item.pinCount === 1 ? 'pin' : 'pins'}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenSessionAnalytics(item.session.id)}
                      aria-label={`View ${item.session.title} analytics`}
                      className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-0.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-floating)] px-3 py-1.5 text-[12px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] min-[375px]:px-3.5 min-[375px]:text-[12.5px]"
                    >
                      <span>View</span>
                      <ChevronRight
                        className="h-3.5 w-3.5 shrink-0"
                        strokeWidth={2.2}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
