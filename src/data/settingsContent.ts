import type { MapStyleId, MapViewMode } from './mapVisualConfig';

export interface ExplodedLayerItem {
  id:
    | 'base-map'
    | 'users-per-neighbourhood'
    | 'routes'
    | 'network-strength'
    | 'house-clusters';
  order: number;
  label: string;
}

export const APPROVED_EXPLODED_LAYERS: readonly ExplodedLayerItem[] = [
  { id: 'base-map', order: 1, label: 'Base Map' },
  {
    id: 'users-per-neighbourhood',
    order: 2,
    label: 'Users per Neighbourhood',
  },
  { id: 'routes', order: 3, label: 'Routes' },
  { id: 'network-strength', order: 4, label: 'Network Strength' },
  { id: 'house-clusters', order: 5, label: 'House Clusters' },
] as const;

export interface MapVisualizationPreferences {
  mapStyle: MapStyleId;
  viewMode: MapViewMode;
  explodedMode: boolean;
  rememberLastView: boolean;
  defaultStyle: MapStyleId;
  defaultViewMode: MapViewMode;
  visibleLayers: Record<ExplodedLayerItem['id'], boolean>;
}

export const INITIAL_MAP_VISUALIZATION_PREFERENCES: MapVisualizationPreferences = {
  mapStyle: 'satellite',
  viewMode: '2d',
  explodedMode: false,
  rememberLastView: true,
  defaultStyle: 'satellite',
  defaultViewMode: '2d',
  visibleLayers: {
    'base-map': true,
    'users-per-neighbourhood': true,
    routes: true,
    'network-strength': true,
    'house-clusters': true,
  },
};

export interface AboutAppMetadata {
  applicationName: string;
  shortName: string;
  version: string;
  buildNumber: string;
  packageId: string;
  description: string;
  openSourceLibraries: readonly string[];
}

/**
 * Values verified directly from metadata.json, android/app/build.gradle, and package.json.
 */
export const ABOUT_APP_METADATA: AboutAppMetadata = {
  applicationName: 'FUSE: FIELD-I',
  shortName: 'FIELD-I',
  version: '1.0',
  buildNumber: '1',
  packageId: 'com.fuse.fieldi',
  description:
    'FUSE: FIELD-I (Field Intelligence) — Android-focused geospatial field-intelligence application foundation.',
  openSourceLibraries: [
    'React 19',
    'Vite',
    'Tailwind CSS',
    'Motion',
    'Lucide React',
    'Capacitor Android',
  ],
} as const;
