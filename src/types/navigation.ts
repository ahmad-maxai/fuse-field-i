export type PrimaryDestination = 'map' | 'analytics' | 'session';

export interface NavigationDestinationItem {
  id: PrimaryDestination;
  label: string;
}

export const PRIMARY_DESTINATIONS: readonly NavigationDestinationItem[] = [
  { id: 'map', label: 'Map' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'session', label: 'Session' },
] as const;
