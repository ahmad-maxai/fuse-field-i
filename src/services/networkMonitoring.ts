export type FieldAvailabilityStatus =
  | 'measured'
  | 'unavailable'
  | 'restricted'
  | 'permission-denied'
  | 'disabled-by-preference';

export type NetworkTransportType =
  | 'cellular'
  | 'wifi'
  | 'ethernet'
  | 'bluetooth'
  | 'vpn'
  | 'other'
  | 'none'
  | 'unavailable'
  | 'restricted';

export type NetworkSignalTier =
  | 'strong'
  | 'moderate'
  | 'weak'
  | 'loss'
  | 'unmeasured';

export type NetworkLocationStatus = 'attached' | 'unavailable';

export type NetworkMeasurementSource = 'native-android' | 'web-browser';

export interface NetworkMeasurementRecord {
  id: string;
  sessionId: string;
  timestamp: number;
  triggerEvent: string;
  source: NetworkMeasurementSource;
  syncStatus: 'not-synced' | 'synced';

  // Geographic association (strictly real GPS coords or null — never fabricated)
  latitude: number | null;
  longitude: number | null;
  gpsAccuracyMeters: number | null;
  gpsFixTimestamp: number | null;
  locationStatus: NetworkLocationStatus;

  // General connectivity
  connectivityStatus: FieldAvailabilityStatus;
  isConnected: boolean | null;
  internetValidated: boolean | null;
  activeTransport: NetworkTransportType;
  isMetered: boolean | null;

  // Cellular network (never zero-coerced)
  cellularStatus: FieldAvailabilityStatus;
  cellularNetworkType: string;
  networkGeneration: string;
  operatorName: string | null;
  mcc: string | null;
  mnc: string | null;
  signalDbm: number | null;
  signalLevel: number | null;
  rsrp: number | null;
  rsrq: number | null;
  rssnr: number | null;
  cqi: number | null;
  cellId: number | null;
  tac: number | null;
  pci: number | null;
  cellIdentityStatus: FieldAvailabilityStatus;
  registrationState: string;

  // Wi-Fi (privacy-first: no SSID, BSSID, MAC, or credentials)
  wifiStatus: FieldAvailabilityStatus;
  wifiConnected: boolean | null;
  wifiRssiDbm: number | null;
  wifiLinkSpeedMbps: number | null;
  wifiFrequencyMhz: number | null;
  wifiBand: string;

  // Derived tier strictly from genuine measured values (never invented)
  signalTier: NetworkSignalTier;
}

export interface NetworkMonitorPreferences {
  includeSignalInfo: boolean;
  includeConnectivityInfo: boolean;
}

export const NETWORK_PREFS_STORAGE_KEY = 'fieldi-network-prefs-v1';

export function readStoredNetworkPreferences(): NetworkMonitorPreferences {
  if (typeof window === 'undefined') {
    return { includeSignalInfo: true, includeConnectivityInfo: true };
  }
  try {
    const raw = window.localStorage.getItem(NETWORK_PREFS_STORAGE_KEY);
    if (!raw) return { includeSignalInfo: true, includeConnectivityInfo: true };
    const parsed = JSON.parse(raw) as Partial<NetworkMonitorPreferences>;
    return {
      includeSignalInfo:
        typeof parsed.includeSignalInfo === 'boolean'
          ? parsed.includeSignalInfo
          : true,
      includeConnectivityInfo:
        typeof parsed.includeConnectivityInfo === 'boolean'
          ? parsed.includeConnectivityInfo
          : true,
    };
  } catch {
    return { includeSignalInfo: true, includeConnectivityInfo: true };
  }
}

export function writeStoredNetworkPreferences(
  prefs: NetworkMonitorPreferences,
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NETWORK_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage failures
  }
}

function asFiniteNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asBooleanOrNull(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function asNonEmptyStringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null;
}

function asAvailabilityStatus(
  value: unknown,
  fallback: FieldAvailabilityStatus = 'unavailable',
): FieldAvailabilityStatus {
  if (
    value === 'measured' ||
    value === 'unavailable' ||
    value === 'restricted' ||
    value === 'permission-denied' ||
    value === 'disabled-by-preference'
  ) {
    return value;
  }
  return fallback;
}

function asTransportType(value: unknown): NetworkTransportType {
  if (
    value === 'cellular' ||
    value === 'wifi' ||
    value === 'ethernet' ||
    value === 'bluetooth' ||
    value === 'vpn' ||
    value === 'other' ||
    value === 'none' ||
    value === 'unavailable' ||
    value === 'restricted'
  ) {
    return value;
  }
  return 'unavailable';
}

/**
 * Computes an honest signal tier strictly from genuinely measured radio dBm/RSRP/RSSI
 * or confirmed network loss. Never assigns strong/weak to unmeasured points.
 */
export function classifyNetworkSignalTier(params: {
  isConnected: boolean | null;
  activeTransport: NetworkTransportType;
  rsrp: number | null;
  signalDbm: number | null;
  wifiRssiDbm: number | null;
  signalLevel: number | null;
}): NetworkSignalTier {
  if (params.isConnected === false || params.activeTransport === 'none') {
    return 'loss';
  }

  // Wi-Fi RSSI (dBm)
  if (params.activeTransport === 'wifi' && params.wifiRssiDbm !== null) {
    if (params.wifiRssiDbm >= -60) return 'strong';
    if (params.wifiRssiDbm >= -75) return 'moderate';
    return 'weak';
  }

  // Cellular RSRP (LTE / 5G NR)
  if (params.rsrp !== null) {
    if (params.rsrp >= -85) return 'strong';
    if (params.rsrp >= -105) return 'moderate';
    return 'weak';
  }

  // Generic cellular dBm
  if (params.signalDbm !== null) {
    if (params.signalDbm >= -85) return 'strong';
    if (params.signalDbm >= -105) return 'moderate';
    return 'weak';
  }

  // Android signal level bar fallback (0..4) only when truly reported
  if (params.signalLevel !== null) {
    if (params.signalLevel >= 3) return 'strong';
    if (params.signalLevel === 2) return 'moderate';
    return 'weak';
  }

  return 'unmeasured';
}

export function normalizeStoredNetworkMeasurement(
  raw: unknown,
): NetworkMeasurementRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  const id = asNonEmptyStringOrNull(c.id);
  const sessionId = asNonEmptyStringOrNull(c.sessionId);
  const timestamp = asFiniteNumberOrNull(c.timestamp);
  if (!id || !sessionId || timestamp === null || timestamp <= 0) {
    return null;
  }

  const rawLat = asFiniteNumberOrNull(c.latitude);
  const rawLng = asFiniteNumberOrNull(c.longitude);
  const hasCoords =
    rawLat !== null &&
    rawLng !== null &&
    rawLat >= -90 &&
    rawLat <= 90 &&
    rawLng >= -180 &&
    rawLng <= 180;

  const isConnected = asBooleanOrNull(c.isConnected);
  const activeTransport = asTransportType(c.activeTransport);
  const signalDbm = asFiniteNumberOrNull(c.signalDbm);
  const signalLevel = asFiniteNumberOrNull(c.signalLevel);
  const rsrp = asFiniteNumberOrNull(c.rsrp);
  const wifiRssiDbm = asFiniteNumberOrNull(c.wifiRssiDbm);

  const signalTier = classifyNetworkSignalTier({
    isConnected,
    activeTransport,
    rsrp,
    signalDbm,
    wifiRssiDbm,
    signalLevel,
  });

  return {
    id,
    sessionId,
    timestamp,
    triggerEvent: asNonEmptyStringOrNull(c.triggerEvent) ?? 'periodic',
    source: c.source === 'native-android' ? 'native-android' : 'web-browser',
    syncStatus: c.syncStatus === 'synced' ? 'synced' : 'not-synced',

    latitude: hasCoords ? rawLat : null,
    longitude: hasCoords ? rawLng : null,
    gpsAccuracyMeters: hasCoords
      ? asFiniteNumberOrNull(c.gpsAccuracyMeters)
      : null,
    gpsFixTimestamp: hasCoords ? asFiniteNumberOrNull(c.gpsFixTimestamp) : null,
    locationStatus: hasCoords ? 'attached' : 'unavailable',

    connectivityStatus: asAvailabilityStatus(c.connectivityStatus),
    isConnected,
    internetValidated: asBooleanOrNull(c.internetValidated),
    activeTransport,
    isMetered: asBooleanOrNull(c.isMetered),

    cellularStatus: asAvailabilityStatus(c.cellularStatus),
    cellularNetworkType:
      asNonEmptyStringOrNull(c.cellularNetworkType) ?? 'unavailable',
    networkGeneration:
      asNonEmptyStringOrNull(c.networkGeneration) ?? 'unavailable',
    operatorName: asNonEmptyStringOrNull(c.operatorName),
    mcc: asNonEmptyStringOrNull(c.mcc),
    mnc: asNonEmptyStringOrNull(c.mnc),
    signalDbm,
    signalLevel,
    rsrp,
    rsrq: asFiniteNumberOrNull(c.rsrq),
    rssnr: asFiniteNumberOrNull(c.rssnr),
    cqi: asFiniteNumberOrNull(c.cqi),
    cellId: asFiniteNumberOrNull(c.cellId),
    tac: asFiniteNumberOrNull(c.tac),
    pci: asFiniteNumberOrNull(c.pci),
    cellIdentityStatus: asAvailabilityStatus(c.cellIdentityStatus),
    registrationState:
      asNonEmptyStringOrNull(c.registrationState) ?? 'unavailable',

    wifiStatus: asAvailabilityStatus(c.wifiStatus),
    wifiConnected: asBooleanOrNull(c.wifiConnected),
    wifiRssiDbm,
    wifiLinkSpeedMbps: asFiniteNumberOrNull(c.wifiLinkSpeedMbps),
    wifiFrequencyMhz: asFiniteNumberOrNull(c.wifiFrequencyMhz),
    wifiBand: asNonEmptyStringOrNull(c.wifiBand) ?? 'unavailable',

    signalTier,
  };
}

export interface NetworkStrengthFeatureProperties {
  measurementId: string;
  sessionId: string;
  timestamp: number;
  activeTransport: NetworkTransportType;
  networkGeneration: string;
  cellularNetworkType: string;
  operatorName: string | null;
  signalTier: NetworkSignalTier;
  primaryDbm: number | null;
  signalLabel: string;
  isConnected: boolean | null;
  gpsAccuracyMeters: number | null;
  source: NetworkMeasurementSource;
  wifiBand: string;
  wifiLinkSpeedMbps: number | null;
  rsrp: number | null;
  rsrq: number | null;
  rssnr: number | null;
}

export interface NetworkStrengthGeoJson {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    geometry: {
      type: 'Point';
      coordinates: [number, number];
    };
    properties: NetworkStrengthFeatureProperties;
  }>;
}

/**
 * Formats the primary genuinely measured signal value without inventing values.
 */
export function formatNetworkSignalSummary(
  record: NetworkMeasurementRecord,
): string {
  if (record.isConnected === false || record.activeTransport === 'none') {
    return 'No connection';
  }
  if (record.activeTransport === 'wifi') {
    if (record.wifiRssiDbm !== null) {
      const bandSuffix =
        record.wifiBand && record.wifiBand !== 'unavailable'
          ? ` · ${record.wifiBand}`
          : '';
      return `${Math.round(record.wifiRssiDbm)} dBm${bandSuffix}`;
    }
    if (record.wifiStatus === 'permission-denied') return 'Permission denied';
    if (record.wifiStatus === 'restricted') return 'Restricted';
    return 'Unavailable';
  }
  if (record.rsrp !== null) {
    return `${Math.round(record.rsrp)} dBm (RSRP)`;
  }
  if (record.signalDbm !== null) {
    return `${Math.round(record.signalDbm)} dBm`;
  }
  if (record.signalLevel !== null) {
    return `Level ${record.signalLevel}/4`;
  }
  if (record.cellularStatus === 'permission-denied') return 'Permission denied';
  if (record.cellularStatus === 'restricted') return 'Restricted';
  if (record.cellularStatus === 'disabled-by-preference') {
    return 'Disabled in Settings';
  }
  return 'Unavailable';
}

export function formatNetworkTypeLabel(
  record: NetworkMeasurementRecord,
): string {
  if (record.isConnected === false || record.activeTransport === 'none') {
    return 'Offline / None';
  }
  if (record.activeTransport === 'wifi') {
    return record.wifiBand && record.wifiBand !== 'unavailable'
      ? `Wi-Fi (${record.wifiBand})`
      : 'Wi-Fi';
  }
  if (record.activeTransport === 'cellular') {
    if (
      record.cellularNetworkType &&
      record.cellularNetworkType !== 'unavailable' &&
      record.cellularNetworkType !== 'unknown' &&
      record.cellularNetworkType !== 'permission-denied'
    ) {
      return `Cellular · ${record.cellularNetworkType}`;
    }
    if (record.networkGeneration && record.networkGeneration !== 'unavailable') {
      return `Cellular · ${record.networkGeneration}`;
    }
    if (record.cellularNetworkType === 'permission-denied') {
      return 'Cellular (restricted)';
    }
    return 'Cellular';
  }
  if (record.activeTransport === 'ethernet') return 'Ethernet';
  if (record.activeTransport === 'bluetooth') return 'Bluetooth';
  if (record.activeTransport === 'vpn') return 'VPN';
  if (record.activeTransport === 'restricted') return 'Restricted';
  return 'Unavailable';
}

export function formatNetworkOperatorLabel(
  operatorName: string | null | undefined,
): string {
  if (typeof operatorName !== 'string') return 'Unverified';
  const trimmed = operatorName.trim();
  if (!trimmed) return 'Unverified';
  const lower = trimmed.toLowerCase();
  if (
    lower === 'null' ||
    lower === 'undefined' ||
    lower === 'unknown' ||
    lower === 'unavailable' ||
    lower === 'n/a'
  ) {
    return 'Unverified';
  }
  return trimmed;
}

export function formatConnectivityStateLabel(
  record: NetworkMeasurementRecord | null,
): string {
  if (!record) return 'No measurements yet';
  if (record.connectivityStatus === 'disabled-by-preference') {
    return 'Disabled in Settings';
  }
  if (record.connectivityStatus === 'permission-denied') {
    return 'Permission denied';
  }
  if (record.isConnected === false || record.activeTransport === 'none') {
    return 'Disconnected';
  }
  if (record.isConnected === true) {
    if (record.internetValidated === true) return 'Connected (validated)';
    if (record.internetValidated === false) return 'Connected (no internet)';
    return 'Connected';
  }
  return 'Unavailable';
}

/**
 * Builds GeoJSON strictly from genuinely georeferenced measurements.
 * Records without GPS coordinates are intentionally excluded from map geometry
 * (never placed at [0,0]) while remaining preserved in IndexedDB.
 */
export function buildNetworkStrengthGeoJson(
  measurements: readonly NetworkMeasurementRecord[],
  sessionFilterId: string | null = null,
): NetworkStrengthGeoJson {
  const features: NetworkStrengthGeoJson['features'] = [];
  for (const m of measurements) {
    if (sessionFilterId && m.sessionId !== sessionFilterId) continue;
    if (
      m.locationStatus !== 'attached' ||
      m.latitude === null ||
      m.longitude === null
    ) {
      continue;
    }

    const primaryDbm =
      m.activeTransport === 'wifi'
        ? m.wifiRssiDbm
        : (m.rsrp ?? m.signalDbm);

    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [m.longitude, m.latitude],
      },
      properties: {
        measurementId: m.id,
        sessionId: m.sessionId,
        timestamp: m.timestamp,
        activeTransport: m.activeTransport,
        networkGeneration: m.networkGeneration,
        cellularNetworkType: m.cellularNetworkType,
        operatorName: m.operatorName,
        signalTier: m.signalTier,
        primaryDbm,
        signalLabel: formatNetworkSignalSummary(m),
        isConnected: m.isConnected,
        gpsAccuracyMeters: m.gpsAccuracyMeters,
        source: m.source,
        wifiBand: m.wifiBand,
        wifiLinkSpeedMbps: m.wifiLinkSpeedMbps,
        rsrp: m.rsrp,
        rsrq: m.rsrq,
        rssnr: m.rssnr,
      },
    });
  }
  return {
    type: 'FeatureCollection',
    features,
  };
}
