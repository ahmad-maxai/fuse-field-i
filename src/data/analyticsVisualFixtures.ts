export type AnalyticsSecondaryPreviewTarget =
  | 'area-covered'
  | 'pins'
  | 'session-activity';

export interface AnalyticsFilterPill {
  id: string;
  label: string;
  hasCalendarIcon?: boolean;
  hasChevron?: boolean;
  highlighted?: boolean;
}

export interface AnalyticsMetricCardItem {
  id: 'distance' | 'field-time' | 'sessions' | 'areas';
  value: string;
  label: string;
}

export interface AnalyticsRecentSessionItem {
  code: string;
  dateLabel: string;
  durationLabel: string;
  distanceLabel: string;
  areasLabel: string;
}

/**
 * Static illustrative UI content for the Analytics primary screen.
 * Intentionally decoupled from live session storage, GPS telemetry, and calculations.
 */
export const ANALYTICS_SESSION_FILTERS: readonly AnalyticsFilterPill[] = [
  { id: 'all-time', label: 'All Time', hasCalendarIcon: true, hasChevron: true },
  { id: 'all', label: 'All' },
  { id: 'session-15', label: '#15', highlighted: true },
] as const;

export const ANALYTICS_PERFORMANCE_METRICS: readonly AnalyticsMetricCardItem[] = [
  {
    id: 'distance',
    value: '26.02 km',
    label: 'Distance Covered',
  },
  {
    id: 'field-time',
    value: '100 hr 23 m',
    label: 'Field Time',
  },
  {
    id: 'sessions',
    value: '51',
    label: 'Sessions Completed',
  },
  {
    id: 'areas',
    value: '25',
    label: 'Areas Visited',
  },
] as const;

/**
 * Normalized relative bar heights (0-100) for the static Activity Trend illustration.
 */
export const ANALYTICS_ACTIVITY_TREND_BARS: readonly number[] = [
  42, 62, 74, 40, 82, 58, 44, 52, 84, 48, 64, 54,
] as const;

export const ANALYTICS_RECENT_SESSION_PREVIEW: AnalyticsRecentSessionItem = {
  code: '#15',
  dateLabel: 'Nov 30, 2026',
  durationLabel: '1h 42m',
  distanceLabel: '26.02 km',
  areasLabel: '25 areas',
} as const;

export const ANALYTICS_SECONDARY_PREVIEW_COPY: Record<
  AnalyticsSecondaryPreviewTarget,
  { title: string; subtitle: string }
> = {
  'area-covered': {
    title: 'Area Covered',
    subtitle:
      'Secondary Geographic Exploration view is awaiting owner specification. Map coverage polygons and network overlays are not active in this stage.',
  },
  pins: {
    title: 'Recorded Pins',
    subtitle:
      'Secondary Pins & Attachments view is awaiting owner specification. Pin coordinates, contacts, and captured media are not connected in this stage.',
  },
  'session-activity': {
    title: 'Session #15 Analytics',
    subtitle:
      'Secondary Session Analytics view is awaiting owner specification. Per-session breakdown charts and route telemetry are not active in this stage.',
  },
};
