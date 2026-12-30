export type AnalyticsSecondaryPreviewTarget =
  | 'area-covered'
  | 'pins'
  | 'session-activity';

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
