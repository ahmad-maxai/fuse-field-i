export type MapStyleId = 'satellite' | 'heat' | 'street';
export type MapViewMode = '2d' | '3d';

export type ExplodedLayerId =
  | 'base-map'
  | 'users-per-neighbourhood'
  | 'routes'
  | 'network-strength'
  | 'house-clusters';

export interface MapDateOption {
  id: string;
  label: string;
}

export interface MapStyleOption {
  id: MapStyleId;
  label: string;
}

export interface MapCameraState {
  center: [number, number]; // [lng, lat] in WGS84 (EPSG:4326)
  zoom: number;
  bearing: number;
  pitch: number;
}

export interface ExplodedLayerDefinition {
  id: ExplodedLayerId;
  order: number;
  label: string;
  emptyState: string;
  futureDataRole: string;
}

/**
 * Default geographic camera centered on real river-corridor urban and agricultural blocks
 * (Sacramento Valley, California). Does not represent a live GPS fix.
 */
export const DEFAULT_MAP_CAMERA: MapCameraState = {
  center: [-121.4944, 38.5816],
  zoom: 12.2,
  bearing: 0,
  pitch: 0,
};

export const MAP_DATE_OPTIONS: readonly MapDateOption[] = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7-days', label: '7 days' },
] as const;

export const MAP_STYLE_OPTIONS: readonly MapStyleOption[] = [
  { id: 'satellite', label: 'Satellite' },
  { id: 'heat', label: 'Heat' },
  { id: 'street', label: 'Street' },
] as const;

export const APPROVED_EXPLODED_LAYER_DEFINITIONS: readonly ExplodedLayerDefinition[] =
  [
    {
      id: 'base-map',
      order: 1,
      label: 'Base Map',
      emptyState: 'Live geographic reference surface',
      futureDataRole: 'Primary coordinate, terrain & imagery reference',
    },
    {
      id: 'users-per-neighbourhood',
      order: 2,
      label: 'Users per Neighbourhood',
      emptyState: 'No neighbourhood data loaded',
      futureDataRole: 'Aggregated area density polygons (WGS84)',
    },
    {
      id: 'routes',
      order: 3,
      label: 'Routes',
      emptyState: 'No recorded routes loaded',
      futureDataRole: 'Session GPS track & path geometry (WGS84)',
    },
    {
      id: 'network-strength',
      order: 4,
      label: 'Network Strength',
      emptyState: 'No telemetry samples loaded',
      futureDataRole: 'Signal coverage & radio observations (WGS84)',
    },
    {
      id: 'house-clusters',
      order: 5,
      label: 'House Clusters',
      emptyState: 'No observation clusters loaded',
      futureDataRole: 'Grouped structure & waypoint clusters (WGS84)',
    },
  ] as const;

export const INITIAL_EXPLODED_LAYER_VISIBILITY: Record<ExplodedLayerId, boolean> =
  {
    'base-map': true,
    'users-per-neighbourhood': true,
    routes: true,
    'network-strength': true,
    'house-clusters': true,
  };
