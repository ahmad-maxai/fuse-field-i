export type SettingsIconKey =
  | 'shield'
  | 'hourglass'
  | 'map-pin'
  | 'radio'
  | 'refresh-cw'
  | 'database'
  | 'layers'
  | 'smartphone'
  | 'info';

export interface SettingsCategoryItem {
  id: string;
  label: string;
  icon: SettingsIconKey;
}

export const SETTINGS_SCROLLABLE_CATEGORIES: readonly SettingsCategoryItem[] = [
  {
    id: 'security-authentication',
    label: 'Security & Authentication',
    icon: 'shield',
  },
  {
    id: 'session-management',
    label: 'Session Management',
    icon: 'hourglass',
  },
  {
    id: 'gps-location',
    label: 'GPS & Location',
    icon: 'map-pin',
  },
  {
    id: 'network-monitoring',
    label: 'Network Monitoring',
    icon: 'radio',
  },
  {
    id: 'synchronization',
    label: 'Synchronization',
    icon: 'refresh-cw',
  },
  {
    id: 'data-storage',
    label: 'Data & Storage',
    icon: 'database',
  },
  {
    id: 'map-visualization',
    label: 'Map & Visualization',
    icon: 'layers',
  },
  {
    id: 'connected-devices',
    label: 'Connected Devices',
    icon: 'smartphone',
  },
] as const;

export const SETTINGS_PINNED_FOOTER_CATEGORY: SettingsCategoryItem = {
  id: 'about',
  label: 'About',
  icon: 'info',
} as const;
