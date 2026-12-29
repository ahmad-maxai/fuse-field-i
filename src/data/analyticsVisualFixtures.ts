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

export interface AreaCoveredPinItem {
  number: 1 | 2 | 3 | 4 | 5;
  /** Normalized percentage position inside the SVG map overlay (0-100) */
  xPct: number;
  yPct: number;
  areaLabel: string;
}

/**
 * Five uniquely numbered illustrative geographic checkpoints (1-5) positioned along
 * the restrained coverage route inside the Area Covered secondary screen.
 */
export const AREA_COVERED_PINS: readonly AreaCoveredPinItem[] = [
  { number: 1, xPct: 33.5, yPct: 27.14, areaLabel: 'Sector 1' },
  { number: 2, xPct: 31.5, yPct: 46.67, areaLabel: 'Sector 2' },
  { number: 3, xPct: 62.5, yPct: 43.33, areaLabel: 'Sector 3' },
  { number: 4, xPct: 55.5, yPct: 64.76, areaLabel: 'Sector 4' },
  { number: 5, xPct: 74.5, yPct: 57.62, areaLabel: 'Sector 5' },
] as const;

export const AREA_COVERED_SUMMARY = {
  heading: 'Coverage Summary #15',
  routesCount: '8',
  routesSubreadout: '0.2k',
  areasVisitedCount: '25',
  lastActivityValue: 'Today',
  unselectedAreaValue: '...',
} as const;

export type AreaCoveredActiveToolbar =
  | 'none'
  | 'mapAppearance'
  | 'layers'
  | 'view';

export type AreaCoveredMapStyleId =
  | 'default'
  | 'street'
  | 'terrain'
  | 'satellite';

export interface AreaCoveredMapStyleOption {
  id: AreaCoveredMapStyleId;
  label: string;
}

export const AREA_COVERED_MAP_STYLES: readonly AreaCoveredMapStyleOption[] = [
  { id: 'default', label: 'Default' },
  { id: 'street', label: 'Street' },
  { id: 'terrain', label: 'Terrain' },
  { id: 'satellite', label: 'Satellite' },
] as const;

export type AreaCoveredOverlayId =
  | 'routes'
  | 'recordedPins'
  | 'networkStrength'
  | 'houseClusters'
  | 'coverageAreas';

export interface AreaCoveredOverlayOption {
  id: AreaCoveredOverlayId;
  label: string;
}

export const AREA_COVERED_OVERLAY_OPTIONS: readonly AreaCoveredOverlayOption[] = [
  { id: 'routes', label: 'Routes' },
  { id: 'recordedPins', label: 'Recorded Pins' },
  { id: 'networkStrength', label: 'Network' },
  { id: 'houseClusters', label: 'House Clusters' },
  { id: 'coverageAreas', label: 'Coverage' },
] as const;

export type PinCategoryFilterId = 'all' | 'observation' | 'contact' | 'photo';

export type PinRecordCategory = Exclude<PinCategoryFilterId, 'all'>;

export interface PinFilterOption {
  id: PinCategoryFilterId;
  label: string;
}

export const PINS_FILTER_OPTIONS: readonly PinFilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'observation', label: 'Observations' },
  { id: 'contact', label: 'Contacts' },
  { id: 'photo', label: 'Photos' },
] as const;

export interface PinRecordFixture {
  id: string;
  title: string;
  description: string;
  timestampLabel: string;
  category: PinRecordCategory;
  categoryLabel: string;
  /** Explicitly marks illustrative UI preview data (not live recorded field records). */
  isIllustrativePreview: true;
}

/**
 * Illustrative UI preview records demonstrating the Pins information hierarchy.
 * These are not live stored user records, and deferred attachments are intentionally excluded.
 */
export const PINS_PREVIEW_RECORDS: readonly PinRecordFixture[] = [
  {
    id: 'preview-pin-1',
    title: 'Water point condition',
    description: 'Pump operational; surrounding area needs drainage inspection.',
    timestampLabel: 'Today · 10:42',
    category: 'observation',
    categoryLabel: 'Observation',
    isIllustrativePreview: true,
  },
  {
    id: 'preview-pin-2',
    title: 'Community contact',
    description: 'Local coordinator details noted for follow-up visit.',
    timestampLabel: 'Yesterday',
    category: 'contact',
    categoryLabel: 'Contact',
    isIllustrativePreview: true,
  },
  {
    id: 'preview-pin-3',
    title: 'Road access observation',
    description: 'Surface damage noted near the north corridor junction.',
    timestampLabel: '26 Dec',
    category: 'observation',
    categoryLabel: 'Observation',
    isIllustrativePreview: true,
  },
  {
    id: 'preview-pin-4',
    title: 'Corridor reference frame',
    description: 'Unpaved approach road framing flagged during preview.',
    timestampLabel: '25 Dec',
    category: 'photo',
    categoryLabel: 'Photo',
    isIllustrativePreview: true,
  },
  {
    id: 'preview-pin-5',
    title: 'Settlement boundary checkpoint',
    description: 'Access point reference logged for corridor mapping.',
    timestampLabel: '24 Dec',
    category: 'observation',
    categoryLabel: 'Observation',
    isIllustrativePreview: true,
  },
] as const;


