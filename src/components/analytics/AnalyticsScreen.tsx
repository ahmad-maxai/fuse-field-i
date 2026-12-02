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
import { FloatingScrollViewport } from '../ui';
import { FourCornerExpandIcon } from './FourCornerExpandIcon';

export interface AnalyticsScreenProps {
  onOpenSecondaryPlaceholder: (target: AnalyticsSecondaryPreviewTarget) => void;
}

function MetricCardIcon({ id }: { id: AnalyticsMetricCardItem['id'] }) {
  switch (id) {
    case 'distance':
      return <Route className="h-6 w-6 shrink-0" strokeWidth={1.85} aria-hidden="true" />;
    case 'field-time':
      return <Clock className="h-6 w-6 shrink-0" strokeWidth={1.85} aria-hidden="true" />;
    case 'sessions':
      return <CalendarCheck2 className="h-6 w-6 shrink-0" strokeWidth={1.85} aria-hidden="true" />;
    case 'areas':
      return <MapIcon className="h-6 w-6 shrink-0" strokeWidth={1.85} aria-hidden="true" />;
  }
}

export function AnalyticsScreen({
  onOpenSecondaryPlaceholder,
}: AnalyticsScreenProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* 1. Analytics Header — Centered title only (no left/right icons) */}
      <header className="shrink-0 px-5 pt-4 pb-2.5">
        <h1 className="truncate text-center text-[18px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
          Analytics
        </h1>
      </header>

      {/* Scrollable body using shared FloatingScrollViewport with top/bottom fades & hidden scrollbars */}
      <FloatingScrollViewport
        fadeSurface="dock"
        scrollDataAttr="data-analytics-scroll"
        className="min-h-0 flex-1"
        contentClassName="px-4 pt-1.5 pb-6"
      >
        <div className="flex flex-col gap-5">
          {/* 2. Sessions filter area (visual UI controls only) */}
          <section aria-labelledby="analytics-sessions-heading" className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2
                id="analytics-sessions-heading"
                className="text-[15px] font-semibold leading-snug text-[var(--clipmax-fg-primary)]"
              >
                Sessions
              </h2>
              <span className="text-[11px] font-medium text-[var(--clipmax-fg-muted)]">
                Illustrative UI preview
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 min-[375px]:gap-2">
              {ANALYTICS_SESSION_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  aria-disabled="true"
                  className={`inline-flex min-h-[32px] items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium whitespace-nowrap transition-colors min-[375px]:min-h-[34px] min-[375px]:gap-1.5 min-[375px]:px-3 min-[375px]:py-1.5 min-[375px]:text-[12.5px] ${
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
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-transparent px-2 py-1 text-[12px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] min-[375px]:min-h-[34px] min-[375px]:px-2.5 min-[375px]:py-1.5 min-[375px]:text-[12.5px]"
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

          {/* 3. Field Performance metrics (2x2 balanced grid of illustrative values) */}
          <section aria-labelledby="analytics-performance-heading" className="flex flex-col gap-2">
            <h2
              id="analytics-performance-heading"
              className="sr-only"
            >
              Field Performance
            </h2>
            <div className="grid grid-cols-2 gap-2 min-[375px]:gap-2.5">
              {ANALYTICS_PERFORMANCE_METRICS.map((metric) => (
                <div
                  key={metric.id}
                  className="squircle-card flex min-h-[72px] items-center gap-1.5 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2 py-2.5 text-[var(--clipmax-fg-primary)] min-[360px]:gap-2.5 min-[360px]:px-3 min-[375px]:min-h-[76px] min-[375px]:gap-3 min-[375px]:px-3.5 min-[375px]:py-3"
                >
                  <div className="shrink-0 text-[var(--clipmax-fg-primary)] [&>svg]:h-[18px] [&>svg]:w-[18px] min-[360px]:[&>svg]:h-5 min-[360px]:[&>svg]:w-5 min-[375px]:[&>svg]:h-6 min-[375px]:[&>svg]:w-6">
                    <MetricCardIcon id={metric.id} />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-mono-tabular whitespace-nowrap text-[11.5px] font-semibold tracking-[-0.03em] leading-tight text-[var(--clipmax-fg-primary)] min-[360px]:text-[13.5px] min-[360px]:tracking-[-0.015em] min-[375px]:text-[15.5px] min-[375px]:tracking-normal">
                      {metric.value}
                    </span>
                    <span className="text-[10px] font-normal leading-tight text-[var(--clipmax-fg-muted)] min-[360px]:text-[10.5px] min-[375px]:text-[11.5px]">
                      {metric.label}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 4. Activity Trend (static neutral bar-chart illustration) */}
          <section aria-labelledby="analytics-trend-heading" className="flex flex-col gap-2.5">
            <div className="flex items-start gap-2.5">
              <TrendingUp
                className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--clipmax-fg-primary)]"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <h2
                  id="analytics-trend-heading"
                  className="text-[15px] font-semibold leading-snug text-[var(--clipmax-fg-primary)]"
                >
                  Activity Trend
                </h2>
                <p className="text-[12px] leading-snug text-[var(--clipmax-fg-muted)]">
                  Your field activity over time
                </p>
              </div>
            </div>

            <div
              aria-label="Static activity trend bar chart illustration"
              className="squircle-card border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3.5 pt-4 pb-3 min-[375px]:px-4"
            >
              <div className="flex h-[96px] items-end justify-between gap-1.5 border-b border-[var(--clipmax-border-subtle)] pb-0.5 min-[375px]:gap-2">
                {ANALYTICS_ACTIVITY_TREND_BARS.map((heightPct, index) => (
                  <div
                    key={index}
                    className="flex h-full flex-1 items-end"
                  >
                    <div
                      style={{ height: `${heightPct}%` }}
                      className="w-full rounded-t-[4px] bg-[var(--clipmax-fg-subtle)]"
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 5. Geographic Intelligence — two independent sibling cards with intentional right peek */}
          <section aria-labelledby="analytics-geo-heading" className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2.5">
              <MapIcon
                className="h-[18px] w-[18px] shrink-0 text-[var(--clipmax-fg-primary)]"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <h2
                id="analytics-geo-heading"
                className="text-[15px] font-semibold leading-snug text-[var(--clipmax-fg-primary)]"
              >
                Geographic Intelligence
              </h2>
            </div>

            {/* Clipped horizontal showcase preserving intentional right-side peek of Pins card */}
            <div className="-mx-4 overflow-hidden px-4">
              <div className="flex items-stretch gap-3">
                {/* 5A. Independent Area Covered card — full-bleed satellite map surface */}
                <button
                  type="button"
                  data-analytics-card="area-covered"
                  aria-label="Expand Area Covered"
                  onClick={() => onOpenSecondaryPlaceholder('area-covered')}
                  className="squircle-card group relative flex h-[170px] w-[56%] min-w-[180px] shrink-0 flex-col items-center justify-between overflow-hidden border border-[var(--clipmax-border-subtle)] p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <img
                    src="/assets/map/satellite-base.jpg"
                    alt="Satellite map preview for area covered"
                    referrerPolicy="no-referrer"
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                  {/* Subtle protective scrim over imagery only for crisp white/light symbol legibility */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-black/25"
                  />

                  <span aria-hidden="true" className="relative z-10 h-1" />

                  <div className="relative z-10 flex items-center justify-center text-[#FFFFFF] drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]">
                    <FourCornerExpandIcon className="h-[52px] w-[52px]" />
                  </div>

                  <span className="relative z-10 inline-flex min-h-[28px] items-center justify-center rounded-full border border-[rgba(255,255,255,0.2)] bg-[rgba(32,33,36,0.82)] px-4 py-1 text-[12px] font-medium whitespace-nowrap text-[#E8EAED]">
                    Area Covered
                  </span>
                </button>

                {/* 5B. Independent Pins card — charcoal floating surface extending past right edge */}
                <button
                  type="button"
                  data-analytics-card="pins"
                  aria-label="Expand Pins"
                  onClick={() => onOpenSecondaryPlaceholder('pins')}
                  className="squircle-card group relative flex h-[170px] w-[56%] min-w-[180px] shrink-0 flex-col items-center justify-between overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] p-3 text-left text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  {/* Three supporting outline icons cleanly positioned in upper band */}
                  <div
                    aria-label="Pin types: location pin, contact, camera"
                    className="flex items-center justify-center gap-3 text-[var(--clipmax-fg-muted)]"
                  >
                    <MapPin className="h-4 w-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                    <UserRound className="h-4 w-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                    <Camera className="h-4 w-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  </div>

                  {/* Centered large four-arrow outward expand symbol */}
                  <div className="flex items-center justify-center text-[var(--clipmax-fg-primary)]">
                    <FourCornerExpandIcon className="h-[50px] w-[50px]" />
                  </div>

                  {/* Restrained bottom tag */}
                  <span className="inline-flex min-h-[28px] min-w-[88px] items-center justify-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-4 py-1 text-[12px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)]">
                    Pins
                  </span>
                </button>
              </div>
            </div>
          </section>

          {/* 6. Session Activity */}
          <section aria-labelledby="analytics-session-activity-heading" className="flex flex-col gap-2.5">
            <div className="flex items-start gap-2.5">
              <History
                className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--clipmax-fg-primary)]"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <h2
                  id="analytics-session-activity-heading"
                  className="text-[15px] font-semibold leading-snug text-[var(--clipmax-fg-primary)]"
                >
                  Session Activity
                </h2>
                <p className="text-[12px] leading-snug text-[var(--clipmax-fg-muted)]">
                  Recent field sessions
                </p>
              </div>
            </div>

            <div className="squircle-card flex items-center justify-between gap-2.5 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3 py-3 min-[375px]:gap-3 min-[375px]:px-3.5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5 min-[375px]:gap-3">
                <div className="font-mono-tabular flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-secondary)] text-[13px] font-semibold text-[var(--clipmax-fg-primary)]">
                  {ANALYTICS_RECENT_SESSION_PREVIEW.code}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="truncate text-[12.5px] font-semibold leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[13.5px]">
                    {ANALYTICS_RECENT_SESSION_PREVIEW.dateLabel} ·{' '}
                    <span className="font-mono-tabular">
                      {ANALYTICS_RECENT_SESSION_PREVIEW.durationLabel}
                    </span>
                  </p>
                  <p className="font-mono-tabular truncate text-[11.5px] font-normal leading-snug text-[var(--clipmax-fg-muted)] min-[375px]:text-[12px]">
                    {ANALYTICS_RECENT_SESSION_PREVIEW.distanceLabel} ·{' '}
                    {ANALYTICS_RECENT_SESSION_PREVIEW.areasLabel}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenSecondaryPlaceholder('session-activity')}
                aria-label="View Session #15 activity"
                className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-floating)] px-3.5 py-1.5 text-[12.5px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
              >
                <span>View</span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      </FloatingScrollViewport>
    </div>
  );
}
