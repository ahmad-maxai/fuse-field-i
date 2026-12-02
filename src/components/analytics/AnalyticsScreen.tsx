import {
  Calendar,
  CalendarCheck2,
  Camera,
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
  ANALYTICS_ACTIVITY_TREND_BARS,
  ANALYTICS_PERFORMANCE_METRICS,
  ANALYTICS_RECENT_SESSION_PREVIEW,
  ANALYTICS_SESSION_FILTERS,
  type AnalyticsMetricCardItem,
  type AnalyticsSecondaryPreviewTarget,
} from '../../data/analyticsVisualFixtures';
import { FourCornerExpandIcon } from './FourCornerExpandIcon';

export interface AnalyticsScreenProps {
  onOpenSecondaryPlaceholder: (target: AnalyticsSecondaryPreviewTarget) => void;
}

function MetricCardIcon({ id }: { id: AnalyticsMetricCardItem['id'] }) {
  switch (id) {
    case 'distance':
      return <Route className="h-[18px] w-[18px] shrink-0" strokeWidth={1.85} aria-hidden="true" />;
    case 'field-time':
      return <Clock className="h-[18px] w-[18px] shrink-0" strokeWidth={1.85} aria-hidden="true" />;
    case 'sessions':
      return <CalendarCheck2 className="h-[18px] w-[18px] shrink-0" strokeWidth={1.85} aria-hidden="true" />;
    case 'areas':
      return <MapIcon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.85} aria-hidden="true" />;
  }
}

export function AnalyticsScreen({
  onOpenSecondaryPlaceholder,
}: AnalyticsScreenProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* 1. Analytics Header — Centered title inside panel positioned cleanly below status bar */}
      <header className="shrink-0 px-4 pt-3.5 pb-1">
        <h1 className="truncate text-center text-[17.5px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
          Analytics
        </h1>
      </header>

      {/* Scrollable container with hidden scrollbars, preserving reachability without awkward overflow */}
      <div
        data-analytics-scroll
        className="clipmax-scroll flex min-h-0 flex-1 flex-col justify-between gap-2.5 overflow-x-hidden overflow-y-auto px-3.5 pt-1 pb-2.5"
      >
        {/* 2. Sessions filter strip */}
        <section aria-labelledby="analytics-sessions-heading" className="flex shrink-0 flex-col gap-1.5">
          <h2
            id="analytics-sessions-heading"
            className="text-[14.5px] font-semibold leading-snug text-[var(--clipmax-fg-primary)]"
          >
            Sessions
          </h2>

          <div className="flex flex-wrap items-center gap-1.5 min-[375px]:gap-2">
            {ANALYTICS_SESSION_FILTERS.map((filter) => (
              <button
                key={filter.id}
                type="button"
                aria-disabled="true"
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium whitespace-nowrap transition-colors min-[375px]:px-3 min-[375px]:text-[12.5px] ${
                  filter.highlighted
                    ? 'border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                    : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)]'
                }`}
              >
                {filter.hasCalendarIcon ? (
                  <Calendar
                    className="h-3.5 w-3.5 shrink-0 text-[var(--clipmax-fg-primary)]"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                ) : null}
                <span>{filter.label}</span>
                {filter.hasChevron ? (
                  <ChevronDown
                    className="h-3.5 w-3.5 shrink-0 text-[var(--clipmax-fg-muted)]"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            ))}

            <div className="inline-flex items-center gap-1.5 min-[375px]:gap-2">
              <span
                aria-hidden="true"
                className="hidden h-4 w-px shrink-0 bg-[var(--clipmax-border-subtle)] min-[340px]:inline-block"
              />

              <button
                type="button"
                aria-disabled="true"
                className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-transparent px-2 py-1 text-[12px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] min-[375px]:px-2.5 min-[375px]:text-[12.5px]"
              >
                <span>More</span>
                <ChevronDown
                  className="h-3.5 w-3.5 shrink-0 text-[var(--clipmax-fg-muted)]"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </section>

        {/* 3. Field Performance metrics (compact 2x2 grid: 60dp height, compact padding & tight label rhythm) */}
        <section aria-labelledby="analytics-performance-heading" className="shrink-0">
          <h2 id="analytics-performance-heading" className="sr-only">
            Field Performance
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {ANALYTICS_PERFORMANCE_METRICS.map((metric) => (
              <div
                key={metric.id}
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

        {/* 4. Activity Trend (compact ~118dp chart container, no explanatory subtitle) */}
        <section aria-labelledby="analytics-trend-heading" className="flex shrink-0 flex-col gap-1.5">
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

          <div
            aria-label="Static activity trend bar chart illustration"
            className="squircle-card flex h-[115px] items-end border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3 pt-2.5 pb-2"
          >
            <div className="flex h-full w-full items-end justify-between gap-1.5 border-b border-[var(--clipmax-border-subtle)] pb-0.5 min-[375px]:gap-2">
              {ANALYTICS_ACTIVITY_TREND_BARS.map((heightPct, index) => (
                <div key={index} className="flex h-full flex-1 items-end">
                  <div
                    style={{ height: `${heightPct}%` }}
                    className="w-full rounded-t-[4px] bg-[var(--clipmax-fg-subtle)]"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Geographic Intelligence — horizontally swipeable independent cards with intentional right peek */}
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
            {/* 5A. Independent Area Covered card — compact width/height, full-bleed satellite + subtle dark overlay + centered proportional Expand */}
            <button
              type="button"
              data-analytics-card="area-covered"
              aria-label="Expand Area Covered"
              onClick={() => onOpenSecondaryPlaceholder('area-covered')}
              className="squircle-card group relative flex h-[116px] w-[57%] min-w-[174px] shrink-0 snap-start flex-col items-center justify-between overflow-hidden border border-[var(--clipmax-border-subtle)] px-2.5 pt-2 pb-2 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
            >
              <img
                src="/assets/map/satellite-base.jpg"
                alt="Satellite map preview for area covered"
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
              />
              {/* 30% dark scrim preserves geographic details while sharpening expand control and label */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-black/30"
              />

              <span aria-hidden="true" className="relative z-10 h-1 shrink-0" />

              <div
                data-analytics-expand-target
                className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center text-[#F8F9FA] drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
              >
                <FourCornerExpandIcon className="h-9 w-9" />
              </div>

              <span className="relative z-10 text-[12.5px] font-semibold leading-none tracking-[0.01em] whitespace-nowrap text-[#FFFFFF] drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                Area Covered
              </span>
            </button>

            {/* 5B. Independent Pins card — balanced compact size with modest right-side peek, charcoal surface & subtle vector backdrop */}
            <button
              type="button"
              data-analytics-card="pins"
              aria-label="Expand Pins"
              onClick={() => onOpenSecondaryPlaceholder('pins')}
              className="squircle-card group relative flex h-[116px] w-[57%] min-w-[174px] shrink-0 snap-start flex-col items-center justify-between overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2.5 pt-2 pb-2 text-center text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
            >
              {/* Balanced low-opacity background illustrations representing recorded pins, contacts, and cameras */}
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

              <span aria-hidden="true" className="relative z-10 h-1 shrink-0" />

              <div
                data-analytics-expand-target
                className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center text-[var(--clipmax-fg-primary)]"
              >
                <FourCornerExpandIcon className="h-9 w-9" />
              </div>

              <span className="relative z-10 text-[12.5px] font-semibold leading-none tracking-[0.01em] whitespace-nowrap text-[var(--clipmax-fg-primary)]">
                Pins
              </span>
            </button>

            {/* Right end margin spacer so horizontal scroll stops cleanly with balanced edge inset */}
            <div aria-hidden="true" className="w-1 shrink-0" />
          </div>
        </section>

        {/* 6. Session Activity — compact card preserving session #15, date, metrics, and View action */}
        <section aria-labelledby="analytics-session-activity-heading" className="flex shrink-0 flex-col gap-1.5">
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

          <div className="squircle-card flex items-center justify-between gap-2 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2.5 py-2 min-[375px]:gap-2.5 min-[375px]:px-3">
            <div className="flex min-w-0 flex-1 items-center gap-2 min-[375px]:gap-2.5">
              <div className="font-mono-tabular flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-secondary)] text-[12px] font-semibold text-[var(--clipmax-fg-primary)]">
                {ANALYTICS_RECENT_SESSION_PREVIEW.code}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="truncate text-[12.5px] font-semibold leading-tight text-[var(--clipmax-fg-primary)] min-[400px]:text-[13px]">
                  {ANALYTICS_RECENT_SESSION_PREVIEW.dateLabel} ·{' '}
                  <span className="font-mono-tabular">
                    {ANALYTICS_RECENT_SESSION_PREVIEW.durationLabel}
                  </span>
                </p>
                <p className="font-mono-tabular truncate text-[11px] font-normal leading-tight text-[var(--clipmax-fg-muted)] min-[400px]:text-[11.5px]">
                  {ANALYTICS_RECENT_SESSION_PREVIEW.distanceLabel} ·{' '}
                  {ANALYTICS_RECENT_SESSION_PREVIEW.areasLabel}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onOpenSecondaryPlaceholder('session-activity')}
              aria-label="View Session #15 activity"
              className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-0.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-floating)] px-3 py-1.5 text-[12px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] min-[375px]:px-3.5 min-[375px]:text-[12.5px]"
            >
              <span>View</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
