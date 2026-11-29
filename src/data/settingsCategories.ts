export type SettingsCategoryId =
  | 'security-authentication'
  | 'session-management'
  | 'gps-location'
  | 'network-monitoring'
  | 'synchronization'
  | 'data-storage'
  | 'map-visualization'
  | 'connected-devices'
  | 'about';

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
  id: SettingsCategoryId;
  label: string;
  description?: string;
  icon: SettingsIconKey;
}

export const SETTINGS_SCROLLABLE_CATEGORIES: readonly SettingsCategoryItem[] = [
  {
    id: 'security-authentication',
    label: 'Security & Authentication',
    description: 'Account access and security controls',
    icon: 'shield',
  },
  {
    id: 'session-management',
    label: 'Session Management',
    description: 'Manage independent field sessions and their records',
    icon: 'hourglass',
  },
  {
    id: 'gps-location',
    label: 'GPS & Location',
    description: 'Location accuracy and recording preferences',
    icon: 'map-pin',
  },
  {
    id: 'network-monitoring',
    label: 'Network Monitoring',
    description: 'Network intelligence and connectivity monitoring',
    icon: 'radio',
  },
  {
    id: 'synchronization',
    label: 'Synchronization',
    description: 'Sync status and pending field records',
    icon: 'refresh-cw',
  },
  {
    id: 'data-storage',
    label: 'Data & Storage',
    description: 'Local data, storage usage and retention',
    icon: 'database',
  },
  {
    id: 'map-visualization',
    label: 'Map & Visualization',
    description: 'Map appearance, spatial layers and visualization modes',
    icon: 'layers',
  },
  {
    id: 'connected-devices',
    label: 'Connected Devices',
    description: 'Devices connected to FIELD-I',
    icon: 'smartphone',
  },
] as const;

export const SETTINGS_PINNED_FOOTER_CATEGORY: SettingsCategoryItem = {
  id: 'about',
  label: 'About',
  icon: 'info',
} as const;
