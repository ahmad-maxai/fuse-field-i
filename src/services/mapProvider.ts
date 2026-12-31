import type {
  LayerSpecification,
  SourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import type { AreaCoveredMapStyleId } from '../data/analyticsVisualFixtures';
import type { MapStyleId, MapViewMode } from '../data/mapVisualConfig';
import type { UiTheme } from '../theme/tokens';

export type MapProviderId = 'open' | 'maptiler' | 'custom';

export interface AttributionEntry {
  label: string;
  url: string;
}

export type MapStyleSpecResult =
  | {
      ready: true;
      providerId: MapProviderId;
      providerLabel: string;
      style: StyleSpecification;
      attributionItems: readonly AttributionEntry[];
    }
  | {
      ready: false;
      providerId: MapProviderId;
      providerLabel: string;
      reason: 'missing-key' | 'missing-custom-url' | 'fetch-error';
      message: string;
      attributionItems: readonly AttributionEntry[];
    };

const OPEN_VECTOR_SOURCE: SourceSpecification = {
  type: 'vector',
  url: 'https://tiles.openfreemap.org/planet',
};

const EOX_SATELLITE_TILE_TEMPLATE =
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg';

const ESRI_WORLD_IMAGERY_TILE_TEMPLATE =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

const AWS_TERRARIUM_DEM_TILE_TEMPLATE =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

const OPENFREEMAP_GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

const EOX_ATTRIBUTION: AttributionEntry = {
  label: 'Sentinel-2 cloudless by EOX (CC BY 4.0)',
  url: 'https://s2maps.eu',
};

const ESRI_ATTRIBUTION: AttributionEntry = {
  label: 'Esri World Imagery',
  url: 'https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9',
};

const TERRAIN_DEM_ATTRIBUTION: AttributionEntry = {
  label: 'Mapzen / AWS Terrain Tiles',
  url: 'https://registry.opendata.aws/terrain-tiles/',
};

const OPENFREEMAP_ATTRIBUTION: AttributionEntry = {
  label: 'OpenFreeMap',
  url: 'https://openfreemap.org',
};

const OSM_ATTRIBUTION: AttributionEntry = {
  label: '© OpenStreetMap contributors',
  url: 'https://www.openstreetmap.org/copyright',
};

const MAPTILER_ATTRIBUTION: AttributionEntry = {
  label: '© MapTiler',
  url: 'https://www.maptiler.com/copyright/',
};

const cachedRemoteStyles = new Map<string, StyleSpecification>();

export function getConfiguredMapProvider(
  overrideProvider?: MapProviderId,
): MapProviderId {
  if (overrideProvider) return overrideProvider;
  const raw = (
    (typeof import.meta.env !== 'undefined'
      ? import.meta.env.VITE_MAP_PROVIDER
      : '') || 'open'
  )
    .toLowerCase()
    .trim();
  if (raw === 'maptiler' || raw === 'custom') return raw;
  return 'open';
}

function build3DBuildingLayer(
  sourceId: string,
  color: string,
  opacity: number,
): LayerSpecification {
  return {
    id: 'fieldi-3d-buildings',
    type: 'fill-extrusion',
    source: sourceId,
    'source-layer': 'building',
    minzoom: 13,
    paint: {
      'fill-extrusion-color': color,
      'fill-extrusion-height': [
        'coalesce',
        ['get', 'render_height'],
        ['get', 'height'],
        10,
      ],
      'fill-extrusion-base': [
        'coalesce',
        ['get', 'render_min_height'],
        ['get', 'min_height'],
        0,
      ],
      'fill-extrusion-opacity': opacity,
    },
  };
}

function buildOpenSatelliteStyle(
  theme: UiTheme,
  viewMode: MapViewMode,
  baseMapVisible: boolean,
  preferHighResImagery = false,
): StyleSpecification {
  const customSatTemplate =
    typeof import.meta.env !== 'undefined'
      ? import.meta.env.VITE_SATELLITE_TILE_URL?.trim()
      : undefined;
  const satelliteTiles = [
    customSatTemplate && customSatTemplate.length > 0
      ? customSatTemplate
      : preferHighResImagery
        ? ESRI_WORLD_IMAGERY_TILE_TEMPLATE
        : EOX_SATELLITE_TILE_TEMPLATE,
  ];
  const isDark = theme === 'dark';
  const baseOpacity = baseMapVisible ? 1 : 0;

  const layers: LayerSpecification[] = [
    {
      id: 'background',
      type: 'background',
      paint: {
        'background-color': isDark ? '#181A1D' : '#E5E8EC',
      },
    },
    {
      id: 'satellite-imagery',
      type: 'raster',
      source: 'satellite-raster',
      paint: {
        'raster-opacity': baseOpacity,
        'raster-fade-duration': 180,
      },
    },
    {
      id: 'satellite-water-line',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      paint: {
        'line-color': 'rgba(205, 224, 236, 0.38)',
        'line-width': 1.2,
        'line-opacity': baseOpacity,
      },
    },
    {
      id: 'satellite-roads-minor',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['!', ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]]],
      paint: {
        'line-color': 'rgba(232, 234, 237, 0.34)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 16, 2.2],
        'line-opacity': baseOpacity,
      },
    },
    {
      id: 'satellite-roads-major',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
      paint: {
        'line-color': 'rgba(232, 234, 237, 0.62)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.8, 14, 3.2],
        'line-opacity': baseOpacity,
      },
    },
    {
      id: 'satellite-admin-boundary',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'boundary',
      filter: ['<=', ['get', 'admin_level'], 6],
      paint: {
        'line-color': 'rgba(232, 234, 237, 0.45)',
        'line-dasharray': [3, 2],
        'line-width': 1,
        'line-opacity': baseOpacity,
      },
    },
  ];

  if (viewMode === '3d') {
    layers.push(
      build3DBuildingLayer(
        'openmaptiles',
        isDark ? '#3C4043' : '#C8CDD3',
        baseMapVisible ? 0.68 : 0,
      ),
    );
  }

  layers.push(
    {
      id: 'satellite-road-labels',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'transportation_name',
      minzoom: 12,
      layout: {
        'symbol-placement': 'line',
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': ['Noto Sans Regular'],
        'text-size': 11,
      },
      paint: {
        'text-color': '#F1F3F4',
        'text-halo-color': 'rgba(20, 22, 25, 0.85)',
        'text-halo-width': 1.4,
        'text-opacity': baseOpacity,
      },
    },
    {
      id: 'satellite-place-labels',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 11, 13, 14],
      },
      paint: {
        'text-color': '#F8F9FA',
        'text-halo-color': 'rgba(18, 20, 23, 0.88)',
        'text-halo-width': 1.6,
        'text-opacity': baseOpacity,
      },
    },
  );

  return {
    version: 8,
    name: 'FUSE FIELD-I Satellite',
    sources: {
      'satellite-raster': {
        type: 'raster',
        tiles: satelliteTiles,
        tileSize: 256,
        maxzoom: preferHighResImagery && !customSatTemplate ? 18 : 14,
      },
      openmaptiles: OPEN_VECTOR_SOURCE,
    },
    glyphs: OPENFREEMAP_GLYPHS,
    layers,
  };
}

function buildOpenTerrainStyle(
  theme: UiTheme,
  viewMode: MapViewMode,
  baseMapVisible: boolean,
): StyleSpecification {
  const isDark = theme === 'dark';
  const baseOpacity = baseMapVisible ? 1 : 0;

  const layers: LayerSpecification[] = [
    {
      id: 'background',
      type: 'background',
      paint: {
        'background-color': isDark ? '#252622' : '#EAE6DA',
      },
    },
    {
      id: 'terrain-landcover-grass',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['grass', 'farmland', 'meadow']]],
      paint: {
        'fill-color': isDark ? '#2C3128' : '#DEE4D1',
        'fill-opacity': baseMapVisible ? 0.72 : 0,
      },
    },
    {
      id: 'terrain-landcover-wood',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['wood', 'forest']]],
      paint: {
        'fill-color': isDark ? '#283329' : '#CBD9C4',
        'fill-opacity': baseMapVisible ? 0.78 : 0,
      },
    },
    {
      id: 'terrain-park',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'park',
      paint: {
        'fill-color': isDark ? '#2B362C' : '#D3DFCA',
        'fill-opacity': baseMapVisible ? 0.65 : 0,
      },
    },
    {
      id: 'terrain-hillshade-relief',
      type: 'hillshade',
      source: 'terrain-dem',
      layout: {
        visibility: baseMapVisible ? 'visible' : 'none',
      },
      paint: {
        'hillshade-illumination-direction': 315,
        'hillshade-illumination-anchor': 'map',
        'hillshade-exaggeration': isDark ? 0.72 : 0.64,
        'hillshade-shadow-color': isDark ? '#111210' : '#4E5047',
        'hillshade-highlight-color': isDark ? '#585A50' : '#FFFFFF',
        'hillshade-accent-color': isDark ? '#32342D' : '#858778',
      },
    },
    {
      id: 'terrain-water',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      paint: {
        'fill-color': isDark ? '#1B2830' : '#B5CBD9',
        'fill-opacity': baseOpacity,
      },
    },
    {
      id: 'terrain-waterway',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      paint: {
        'line-color': isDark ? '#344C5C' : '#87ADC4',
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 15, 2.4],
        'line-opacity': baseOpacity,
      },
    },
    {
      id: 'terrain-roads-minor',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 12,
      filter: ['!', ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]]],
      paint: {
        'line-color': isDark ? 'rgba(214, 210, 196, 0.24)' : 'rgba(90, 86, 74, 0.34)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.6, 16, 1.8],
        'line-opacity': baseOpacity,
      },
    },
    {
      id: 'terrain-roads-major',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
      paint: {
        'line-color': isDark ? '#8C8472' : '#7D7462',
        'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.8, 15, 2.8],
        'line-opacity': baseOpacity,
      },
    },
    {
      id: 'terrain-admin-boundary',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'boundary',
      filter: ['<=', ['get', 'admin_level'], 6],
      paint: {
        'line-color': isDark ? 'rgba(232, 234, 237, 0.24)' : 'rgba(60, 64, 67, 0.28)',
        'line-dasharray': [3, 2],
        'line-width': 1,
        'line-opacity': baseOpacity,
      },
    },
  ];

  if (viewMode === '3d') {
    layers.push(
      build3DBuildingLayer(
        'openmaptiles',
        isDark ? '#45473F' : '#CFCBC0',
        baseMapVisible ? 0.6 : 0,
      ),
    );
  }

  layers.push(
    {
      id: 'terrain-peak-labels',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'mountain_peak',
      minzoom: 9,
      layout: {
        'text-field': [
          'case',
          ['has', 'ele'],
          ['concat', ['coalesce', ['get', 'name:en'], ['get', 'name']], ' · ', ['to-string', ['get', 'ele']], 'm'],
          ['coalesce', ['get', 'name:en'], ['get', 'name']],
        ],
        'text-font': ['Noto Sans Regular'],
        'text-size': 10.5,
      },
      paint: {
        'text-color': isDark ? '#D7D3C5' : '#434137',
        'text-halo-color': isDark ? 'rgba(30, 31, 28, 0.88)' : 'rgba(244, 241, 232, 0.92)',
        'text-halo-width': 1.4,
        'text-opacity': baseOpacity,
      },
    },
    {
      id: 'terrain-place-labels',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 10.5, 13, 13.5],
      },
      paint: {
        'text-color': isDark ? '#E6E4DC' : '#2E2E29',
        'text-halo-color': isDark ? 'rgba(30, 31, 28, 0.9)' : 'rgba(244, 241, 232, 0.9)',
        'text-halo-width': 1.5,
        'text-opacity': baseOpacity,
      },
    },
  );

  return {
    version: 8,
    name: 'FUSE FIELD-I Topographic Terrain',
    sources: {
      openmaptiles: OPEN_VECTOR_SOURCE,
      'terrain-dem': {
        type: 'raster-dem',
        tiles: [AWS_TERRARIUM_DEM_TILE_TEMPLATE],
        tileSize: 256,
        maxzoom: 15,
        encoding: 'terrarium',
      },
    },
    glyphs: OPENFREEMAP_GLYPHS,
    layers,
  };
}

function buildOpenHeatCanvasStyle(
  theme: UiTheme,
  viewMode: MapViewMode,
  baseMapVisible: boolean,
): StyleSpecification {
  const isDark = theme === 'dark';
  const baseOpacity = baseMapVisible ? 1 : 0;

  const layers: LayerSpecification[] = [
    {
      id: 'background',
      type: 'background',
      paint: {
        'background-color': isDark ? '#1A1C1F' : '#ECEEF1',
      },
    },
    {
      id: 'heat-landuse-residential',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      filter: ['==', ['get', 'class'], 'residential'],
      paint: {
        'fill-color': isDark ? '#25282C' : '#E2E5E9',
        'fill-opacity': baseMapVisible ? 0.85 : 0,
      },
    },
    {
      id: 'heat-park',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'park',
      paint: {
        'fill-color': isDark ? '#202423' : '#DDE3DF',
        'fill-opacity': baseMapVisible ? 0.85 : 0,
      },
    },
    {
      id: 'heat-water',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      paint: {
        'fill-color': isDark ? '#121518' : '#CFD6DC',
        'fill-opacity': baseOpacity,
      },
    },
    {
      id: 'heat-buildings-2d',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 12,
      paint: {
        'fill-color': isDark ? '#32363B' : '#D5D9DF',
        'fill-outline-color': isDark ? '#3C4043' : '#C2C7CE',
        'fill-opacity': baseMapVisible ? (viewMode === '3d' ? 0.35 : 0.88) : 0,
      },
    },
    {
      id: 'heat-roads-minor',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['!', ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]]],
      paint: {
        'line-color': isDark ? '#3A3E44' : '#C5CAD1',
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.7, 16, 2.2],
        'line-opacity': baseOpacity,
      },
    },
    {
      id: 'heat-roads-major',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
      paint: {
        'line-color': isDark ? '#5A6068' : '#9AA1AA',
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.9, 15, 3.6],
        'line-opacity': baseOpacity,
      },
    },
    {
      id: 'heat-boundary',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'boundary',
      filter: ['<=', ['get', 'admin_level'], 8],
      paint: {
        'line-color': isDark ? 'rgba(232,234,237,0.2)' : 'rgba(32,33,36,0.22)',
        'line-dasharray': [2, 2],
        'line-width': 1,
        'line-opacity': baseOpacity,
      },
    },
  ];

  if (viewMode === '3d') {
    layers.push(
      build3DBuildingLayer(
        'openmaptiles',
        isDark ? '#43484E' : '#C7CCD3',
        baseMapVisible ? 0.86 : 0,
      ),
    );
  }

  layers.push({
    id: 'heat-place-labels',
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': 'place',
    layout: {
      'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 6, 10.5, 13, 13.5],
    },
    paint: {
      'text-color': isDark ? '#D2D6DC' : '#2E3236',
      'text-halo-color': isDark ? 'rgba(24,26,29,0.9)' : 'rgba(244,245,246,0.9)',
      'text-halo-width': 1.5,
      'text-opacity': baseOpacity,
    },
  });

  return {
    version: 8,
    name: 'FUSE FIELD-I Spatial Density Base',
    sources: {
      openmaptiles: OPEN_VECTOR_SOURCE,
    },
    glyphs: OPENFREEMAP_GLYPHS,
    layers,
  };
}

async function fetchCachedStyle(url: string): Promise<StyleSpecification> {
  const existing = cachedRemoteStyles.get(url);
  if (existing) return existing;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Style request failed (${res.status})`);
  }
  const json = (await res.json()) as StyleSpecification;
  cachedRemoteStyles.set(url, json);
  return json;
}

function adaptStyleForViewAndVisibility(
  rawStyle: StyleSpecification,
  theme: UiTheme,
  viewMode: MapViewMode,
  baseMapVisible: boolean,
): StyleSpecification {
  const cloned: StyleSpecification = {
    ...rawStyle,
    layers: rawStyle.layers.map((layer) => {
      if (baseMapVisible) return layer;
      if (layer.type === 'background') return layer;
      return {
        ...layer,
        layout: {
          ...(layer.layout ?? {}),
          visibility: 'none',
        },
      };
    }),
  };

  if (viewMode === '3d' && cloned.sources?.openmaptiles) {
    const hasExtrusion = cloned.layers.some(
      (layer) => layer.type === 'fill-extrusion',
    );
    if (!hasExtrusion) {
      const buildingIndex = cloned.layers.findIndex((layer) =>
        layer.id.includes('building'),
      );
      const insertAt =
        buildingIndex >= 0 ? buildingIndex + 1 : cloned.layers.length;
      const extrusionLayer = build3DBuildingLayer(
        'openmaptiles',
        theme === 'dark' ? '#3C4043' : '#CFD4DA',
        baseMapVisible ? 0.8 : 0,
      );
      cloned.layers = [
        ...cloned.layers.slice(0, insertAt),
        extrusionLayer,
        ...cloned.layers.slice(insertAt),
      ];
    }
  }

  return cloned;
}

export async function resolveAreaCoveredMapStyleSpec({
  styleId,
  theme,
  viewMode,
  baseMapVisible,
  overrideProvider,
}: {
  styleId: AreaCoveredMapStyleId;
  theme: UiTheme;
  viewMode: MapViewMode;
  baseMapVisible: boolean;
  overrideProvider?: MapProviderId;
}): Promise<MapStyleSpecResult> {
  const providerId = getConfiguredMapProvider(overrideProvider);

  if (providerId === 'maptiler') {
    const apiKey =
      (typeof import.meta.env !== 'undefined'
        ? import.meta.env.VITE_MAPTILER_API_KEY?.trim()
        : '') || '';
    if (!apiKey) {
      return {
        ready: false,
        providerId,
        providerLabel: 'MapTiler Cloud',
        reason: 'missing-key',
        message:
          'VITE_MAP_PROVIDER is set to "maptiler" without VITE_MAPTILER_API_KEY configured.',
        attributionItems: [MAPTILER_ATTRIBUTION, OSM_ATTRIBUTION],
      };
    }

    const styleSlug =
      styleId === 'satellite'
        ? 'hybrid'
        : styleId === 'terrain'
          ? 'outdoor-v2'
          : styleId === 'street'
            ? 'streets-v2'
            : theme === 'dark'
              ? 'dataviz-dark'
              : 'dataviz-light';

    try {
      const remoteStyle = await fetchCachedStyle(
        `https://api.maptiler.com/maps/${styleSlug}/style.json?key=${encodeURIComponent(apiKey)}`,
      );
      return {
        ready: true,
        providerId,
        providerLabel: 'MapTiler Cloud',
        style: adaptStyleForViewAndVisibility(
          remoteStyle,
          theme,
          viewMode,
          baseMapVisible,
        ),
        attributionItems: [MAPTILER_ATTRIBUTION, OSM_ATTRIBUTION],
      };
    } catch (error) {
      return {
        ready: false,
        providerId,
        providerLabel: 'MapTiler Cloud',
        reason: 'fetch-error',
        message:
          error instanceof Error
            ? error.message
            : `Unable to load MapTiler ${styleId} style.`,
        attributionItems: [MAPTILER_ATTRIBUTION, OSM_ATTRIBUTION],
      };
    }
  }

  if (providerId === 'custom') {
    const hasEnv = typeof import.meta.env !== 'undefined';
    const urlMap: Record<AreaCoveredMapStyleId, string> = {
      default: (hasEnv ? import.meta.env.VITE_MAP_STYLE_HEAT?.trim() : '') || '',
      street: (hasEnv ? import.meta.env.VITE_MAP_STYLE_STREET?.trim() : '') || '',
      terrain: (hasEnv ? import.meta.env.VITE_MAP_STYLE_HEAT?.trim() : '') || '',
      satellite: (hasEnv ? import.meta.env.VITE_MAP_STYLE_SATELLITE?.trim() : '') || '',
    };
    const targetUrl = urlMap[styleId];
    if (!targetUrl) {
      return {
        ready: false,
        providerId,
        providerLabel: 'Custom Map Provider',
        reason: 'missing-custom-url',
        message: `Missing style URL environment variable for "${styleId}" style.`,
        attributionItems: [OSM_ATTRIBUTION],
      };
    }

    try {
      const remoteStyle = await fetchCachedStyle(targetUrl);
      return {
        ready: true,
        providerId,
        providerLabel: 'Custom Map Provider',
        style: adaptStyleForViewAndVisibility(
          remoteStyle,
          theme,
          viewMode,
          baseMapVisible,
        ),
        attributionItems: [OSM_ATTRIBUTION],
      };
    } catch (error) {
      return {
        ready: false,
        providerId,
        providerLabel: 'Custom Map Provider',
        reason: 'fetch-error',
        message:
          error instanceof Error
            ? error.message
            : `Unable to fetch custom ${styleId} map style.`,
        attributionItems: [OSM_ATTRIBUTION],
      };
    }
  }

  // Open provider: 4 genuinely distinct map presentations
  if (styleId === 'satellite') {
    return {
      ready: true,
      providerId: 'open',
      providerLabel: 'Esri World Imagery + OpenFreeMap',
      style: buildOpenSatelliteStyle(theme, viewMode, baseMapVisible, true),
      attributionItems: [
        ESRI_ATTRIBUTION,
        OPENFREEMAP_ATTRIBUTION,
        OSM_ATTRIBUTION,
      ],
    };
  }

  if (styleId === 'terrain') {
    return {
      ready: true,
      providerId: 'open',
      providerLabel: 'OpenFreeMap + AWS Terrain Hillshade',
      style: buildOpenTerrainStyle(theme, viewMode, baseMapVisible),
      attributionItems: [
        TERRAIN_DEM_ATTRIBUTION,
        OPENFREEMAP_ATTRIBUTION,
        OSM_ATTRIBUTION,
      ],
    };
  }

  if (styleId === 'street') {
    try {
      const remoteStyle = await fetchCachedStyle(
        'https://tiles.openfreemap.org/styles/liberty',
      );
      return {
        ready: true,
        providerId: 'open',
        providerLabel: 'OpenFreeMap Liberty Streets',
        style: adaptStyleForViewAndVisibility(
          remoteStyle,
          theme,
          viewMode,
          baseMapVisible,
        ),
        attributionItems: [OPENFREEMAP_ATTRIBUTION, OSM_ATTRIBUTION],
      };
    } catch (error) {
      return {
        ready: false,
        providerId: 'open',
        providerLabel: 'OpenFreeMap Liberty Streets',
        reason: 'fetch-error',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load Street map style.',
        attributionItems: [OPENFREEMAP_ATTRIBUTION, OSM_ATTRIBUTION],
      };
    }
  }

  // "default": clean FIELD-I neutral base cartography (Dark slate or Light Positron)
  try {
    const defaultUrl =
      theme === 'dark'
        ? 'https://tiles.openfreemap.org/styles/dark'
        : 'https://tiles.openfreemap.org/styles/positron';
    const remoteStyle = await fetchCachedStyle(defaultUrl);
    return {
      ready: true,
      providerId: 'open',
      providerLabel: 'OpenFreeMap Standard Base',
      style: adaptStyleForViewAndVisibility(
        remoteStyle,
        theme,
        viewMode,
        baseMapVisible,
      ),
      attributionItems: [OPENFREEMAP_ATTRIBUTION, OSM_ATTRIBUTION],
    };
  } catch (error) {
    return {
      ready: false,
      providerId: 'open',
      providerLabel: 'OpenFreeMap Standard Base',
      reason: 'fetch-error',
      message:
        error instanceof Error
          ? error.message
          : 'Unable to load Default map style.',
      attributionItems: [OPENFREEMAP_ATTRIBUTION, OSM_ATTRIBUTION],
    };
  }
}

export async function resolveMapStyleSpec({
  styleId,
  theme,
  viewMode,
  baseMapVisible,
  overrideProvider,
}: {
  styleId: MapStyleId;
  theme: UiTheme;
  viewMode: MapViewMode;
  baseMapVisible: boolean;
  overrideProvider?: MapProviderId;
}): Promise<MapStyleSpecResult> {
  const providerId = getConfiguredMapProvider(overrideProvider);

  if (providerId === 'maptiler') {
    const apiKey = import.meta.env.VITE_MAPTILER_API_KEY?.trim() || '';
    if (!apiKey) {
      return {
        ready: false,
        providerId,
        providerLabel: 'MapTiler Cloud',
        reason: 'missing-key',
        message:
          'VITE_MAP_PROVIDER is set to "maptiler" without VITE_MAPTILER_API_KEY configured.',
        attributionItems: [MAPTILER_ATTRIBUTION, OSM_ATTRIBUTION],
      };
    }

    const styleSlug =
      styleId === 'satellite'
        ? 'hybrid'
        : styleId === 'heat'
          ? theme === 'dark'
            ? 'dataviz-dark'
            : 'dataviz-light'
          : theme === 'dark'
            ? 'streets-v2-dark'
            : 'streets-v2';

    try {
      const remoteStyle = await fetchCachedStyle(
        `https://api.maptiler.com/maps/${styleSlug}/style.json?key=${encodeURIComponent(apiKey)}`,
      );
      return {
        ready: true,
        providerId,
        providerLabel: 'MapTiler Cloud',
        style: adaptStyleForViewAndVisibility(
          remoteStyle,
          theme,
          viewMode,
          baseMapVisible,
        ),
        attributionItems: [MAPTILER_ATTRIBUTION, OSM_ATTRIBUTION],
      };
    } catch (error) {
      return {
        ready: false,
        providerId,
        providerLabel: 'MapTiler Cloud',
        reason: 'fetch-error',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load MapTiler style configuration.',
        attributionItems: [MAPTILER_ATTRIBUTION, OSM_ATTRIBUTION],
      };
    }
  }

  if (providerId === 'custom') {
    const urlMap: Record<MapStyleId, string> = {
      satellite: import.meta.env.VITE_MAP_STYLE_SATELLITE?.trim() || '',
      heat: import.meta.env.VITE_MAP_STYLE_HEAT?.trim() || '',
      street: import.meta.env.VITE_MAP_STYLE_STREET?.trim() || '',
    };
    const targetUrl = urlMap[styleId];
    if (!targetUrl) {
      return {
        ready: false,
        providerId,
        providerLabel: 'Custom Map Provider',
        reason: 'missing-custom-url',
        message: `Missing style URL environment variable for "${styleId}" style.`,
        attributionItems: [OSM_ATTRIBUTION],
      };
    }

    try {
      const remoteStyle = await fetchCachedStyle(targetUrl);
      return {
        ready: true,
        providerId,
        providerLabel: 'Custom Map Provider',
        style: adaptStyleForViewAndVisibility(
          remoteStyle,
          theme,
          viewMode,
          baseMapVisible,
        ),
        attributionItems: [OSM_ATTRIBUTION],
      };
    } catch (error) {
      return {
        ready: false,
        providerId,
        providerLabel: 'Custom Map Provider',
        reason: 'fetch-error',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to fetch custom map style URL.',
        attributionItems: [OSM_ATTRIBUTION],
      };
    }
  }

  // Default: keyless open providers (EOX Sentinel-2 CC-BY-4.0 + OpenFreeMap OpenMapTiles)
  if (styleId === 'satellite') {
    return {
      ready: true,
      providerId: 'open',
      providerLabel: 'EOX Sentinel-2 + OpenFreeMap',
      style: buildOpenSatelliteStyle(theme, viewMode, baseMapVisible),
      attributionItems: [
        EOX_ATTRIBUTION,
        OPENFREEMAP_ATTRIBUTION,
        OSM_ATTRIBUTION,
      ],
    };
  }

  if (styleId === 'heat') {
    return {
      ready: true,
      providerId: 'open',
      providerLabel: 'OpenFreeMap Spatial Base',
      style: buildOpenHeatCanvasStyle(theme, viewMode, baseMapVisible),
      attributionItems: [OPENFREEMAP_ATTRIBUTION, OSM_ATTRIBUTION],
    };
  }

  // "street": OpenFreeMap Liberty (standard street aesthetic matching preview thumbnail)
  try {
    const streetUrl =
      theme === 'dark'
        ? 'https://tiles.openfreemap.org/styles/dark'
        : 'https://tiles.openfreemap.org/styles/liberty';
    const remoteStyle = await fetchCachedStyle(streetUrl);
    return {
      ready: true,
      providerId: 'open',
      providerLabel: 'OpenFreeMap Vector Streets',
      style: adaptStyleForViewAndVisibility(
        remoteStyle,
        theme,
        viewMode,
        baseMapVisible,
      ),
      attributionItems: [OPENFREEMAP_ATTRIBUTION, OSM_ATTRIBUTION],
    };
  } catch (error) {
    return {
      ready: false,
      providerId: 'open',
      providerLabel: 'OpenFreeMap Vector Streets',
      reason: 'fetch-error',
      message:
        error instanceof Error
          ? error.message
          : 'Unable to load OpenFreeMap street style.',
      attributionItems: [OPENFREEMAP_ATTRIBUTION, OSM_ATTRIBUTION],
    };
  }
}
