export type AnalyticsSecondaryPreviewTarget =
  | 'area-covered'
  | 'pins'
  | 'session-activity';

export type AreaCoveredMapStyleId = 'satellite' | 'terrain' | 'heat';

export const DEFAULT_AREA_COVERED_MAP_STYLE: AreaCoveredMapStyleId = 'satellite';
export const AREA_COVERED_STYLE_STORAGE_KEY = 'fieldi-area-covered-style-v2';

export interface AreaCoveredMapStyleOption {
  id: AreaCoveredMapStyleId;
  label: string;
}

export const AREA_COVERED_MAP_STYLES: readonly AreaCoveredMapStyleOption[] = [
  { id: 'satellite', label: 'Satellite' },
  { id: 'terrain', label: 'Terrain' },
  { id: 'heat', label: 'Heat' },
] as const;

export function normalizeAreaCoveredMapStyle(
  raw: unknown,
): AreaCoveredMapStyleId {
  if (raw === 'satellite' || raw === 'terrain' || raw === 'heat') {
    return raw;
  }
  return DEFAULT_AREA_COVERED_MAP_STYLE;
}

export function readStoredAreaCoveredMapStyle(): AreaCoveredMapStyleId {
  if (typeof window === 'undefined') {
    return DEFAULT_AREA_COVERED_MAP_STYLE;
  }
  try {
    const raw = window.localStorage.getItem(AREA_COVERED_STYLE_STORAGE_KEY);
    return normalizeAreaCoveredMapStyle(raw);
  } catch {
    return DEFAULT_AREA_COVERED_MAP_STYLE;
  }
}

export function writeStoredAreaCoveredMapStyle(
  styleId: AreaCoveredMapStyleId,
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AREA_COVERED_STYLE_STORAGE_KEY, styleId);
  } catch {
    // Ignore storage errors cleanly
  }
}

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
