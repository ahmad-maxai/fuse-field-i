export type MapStyleId = 'satellite' | 'heat' | 'street';
export type MapViewMode = '2d' | '3d';

export interface MapDateOption {
  id: string;
  label: string;
}

export interface MapStyleOption {
  id: MapStyleId;
  label: string;
}

export const STATIC_SATELLITE_IMAGE = {
  src: '/assets/map/satellite-base.jpg',
  alt: 'Aerial satellite view of urban blocks, river corridor, and surrounding agricultural plots',
  sourceNote: 'Cropped static aerial imagery from owner-supplied reference',
} as const;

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
