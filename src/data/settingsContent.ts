import {
  APPROVED_EXPLODED_LAYER_DEFINITIONS,
  INITIAL_EXPLODED_LAYER_VISIBILITY,
  type ExplodedLayerDefinition,
  type ExplodedLayerId,
  type MapStyleId,
  type MapViewMode,
} from './mapVisualConfig';

export type ExplodedLayerItem = ExplodedLayerDefinition;

export const APPROVED_EXPLODED_LAYERS: readonly ExplodedLayerDefinition[] =
  APPROVED_EXPLODED_LAYER_DEFINITIONS;

export interface MapVisualizationPreferences {
  mapStyle: MapStyleId;
  viewMode: MapViewMode;
  explodedMode: boolean;
  rememberLastView: boolean;
  defaultStyle: MapStyleId;
  defaultViewMode: MapViewMode;
  visibleLayers: Record<ExplodedLayerId, boolean>;
}

export const INITIAL_MAP_VISUALIZATION_PREFERENCES: MapVisualizationPreferences =
  {
    mapStyle: 'satellite',
    viewMode: '2d',
    explodedMode: false,
    rememberLastView: true,
    defaultStyle: 'satellite',
    defaultViewMode: '2d',
    visibleLayers: { ...INITIAL_EXPLODED_LAYER_VISIBILITY },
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
    'MapLibre GL JS',
    'Three.js',
    'Capacitor Android',
  ],
} as const;
