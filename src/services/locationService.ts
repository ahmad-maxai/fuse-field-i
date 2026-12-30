import { Capacitor } from '@capacitor/core';
import { Geolocation, type Position } from '@capacitor/geolocation';

export type LocationPermissionState =
  | 'unknown'
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'permanently-denied';

export type LocationServiceStatus =
  | 'idle'
  | 'checking-permission'
  | 'acquiring'
  | 'ready'
  | 'permission-denied'
  | 'permission-permanently-denied'
  | 'services-disabled'
  | 'error';

export type LocationErrorCode =
  | 'permission-denied'
  | 'permission-permanently-denied'
  | 'services-disabled'
  | 'position-unavailable'
  | 'timeout'
  | 'unsupported'
  | 'unknown';

export interface LocationError {
  code: LocationErrorCode;
  message: string;
}

export interface DeviceLocationFix {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  altitudeMeters: number | null;
  headingDegrees: number | null;
  speedMps: number | null;
  timestamp: number;
}

export interface LocationWatchHandle {
  stop: () => Promise<void>;
}

export interface AcquireLocationOptions {
  enableHighAccuracy?: boolean;
  timeout?: number;
  maximumAge?: number;
}

export interface WatchLocationOptions extends AcquireLocationOptions {
  interval?: number;
  minimumUpdateInterval?: number;
}

const DEFAULT_ACQUIRE_TIMEOUT_MS = 15000;
const DEFAULT_ACQUIRE_MAX_AGE_MS = 5000;
const DEFAULT_WATCH_INTERVAL_MS = 4000;
const DEFAULT_WATCH_MIN_INTERVAL_MS = 2000;

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

function isValidCoordinate(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function toFiniteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function normalizePosition(position: Position): DeviceLocationFix | null {
  const coords = position?.coords;
  if (!coords || !isValidCoordinate(coords.latitude, coords.longitude)) {
    return null;
  }

  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracyMeters: toFiniteOrNull(coords.accuracy),
    altitudeMeters: toFiniteOrNull(coords.altitude),
    headingDegrees: toFiniteOrNull(coords.heading),
    speedMps: toFiniteOrNull(coords.speed),
    timestamp:
      typeof position.timestamp === 'number' &&
      Number.isFinite(position.timestamp)
        ? position.timestamp
        : Date.now(),
  };
}

export function normalizeLocationError(
  error: unknown,
  fallbackMessage = 'Unable to determine your current location.',
): LocationError {
  const errObj =
    typeof error === 'object' && error !== null
      ? (error as { code?: string | number; message?: string })
      : null;
  const rawCode = errObj?.code;
  const rawMsg =
    typeof errObj?.message === 'string'
      ? errObj.message
      : error instanceof Error
        ? error.message
        : String(error ?? '');
  const lower = rawMsg.toLowerCase();

  if (
    lower.includes('location services are not enabled') ||
    lower.includes('location services are disabled') ||
    lower.includes('services disabled') ||
    lower.includes('gps disabled') ||
    rawCode === 'OS-PLUG-GLOC-0007' ||
    rawCode === 'OS-PLUG-GLOC-0009'
  ) {
    return {
      code: 'services-disabled',
      message:
        'Location services are turned off on this device. Enable GPS in system settings and try again.',
    };
  }

  if (
    lower.includes('permanently') ||
    lower.includes('never ask again') ||
    lower.includes('denied forever') ||
    rawCode === 'OS-PLUG-GLOC-0008'
  ) {
    return {
      code: 'permission-permanently-denied',
      message:
        'Location permission is permanently denied. Enable Location for FIELD-I in Android App Settings.',
    };
  }

  if (
    rawCode === 1 ||
    rawCode === 'OS-PLUG-GLOC-0003' ||
    lower.includes('user denied') ||
    lower.includes('permission denied') ||
    lower.includes('location permission')
  ) {
    return {
      code: 'permission-denied',
      message:
        'Location permission was denied. Allow location access to center the map on your real position.',
    };
  }

  if (
    rawCode === 3 ||
    rawCode === 'OS-PLUG-GLOC-0010' ||
    lower.includes('timeout') ||
    lower.includes('timed out')
  ) {
    return {
      code: 'timeout',
      message:
        'Timed out waiting for a GPS fix. Move to an area with a clearer sky view and retry.',
    };
  }

  if (
    rawCode === 2 ||
    rawCode === 'OS-PLUG-GLOC-0002' ||
    lower.includes('position unavailable') ||
    lower.includes('location unavailable') ||
    lower.includes('unable to obtain')
  ) {
    return {
      code: 'position-unavailable',
      message:
        'Current location is temporarily unavailable from device location services.',
    };
  }

  if (
    lower.includes('not supported') ||
    lower.includes('geolocation is not available')
  ) {
    return {
      code: 'unsupported',
      message: 'This device or browser does not support geolocation.',
    };
  }

  return {
    code: 'unknown',
    message: rawMsg.trim() || fallbackMessage,
  };
}

function mapCapacitorPermission(
  state: string | undefined,
): LocationPermissionState {
  if (state === 'granted') return 'granted';
  if (state === 'denied') return 'denied';
  if (state === 'prompt' || state === 'prompt-with-rationale') return 'prompt';
  return 'unknown';
}

export interface PermissionCheckResult {
  permission: LocationPermissionState;
  servicesDisabled: boolean;
  error?: LocationError;
}

/**
 * Checks current foreground location permission without prompting the user.
 * Handles Android throwing when system location services are disabled.
 */
export async function checkLocationPermission(): Promise<PermissionCheckResult> {
  if (isNativePlatform()) {
    try {
      const status = await Geolocation.checkPermissions();
      const effective =
        status.location === 'granted' || status.coarseLocation === 'granted'
          ? 'granted'
          : status.location === 'denied' && status.coarseLocation === 'denied'
            ? 'denied'
            : mapCapacitorPermission(status.location);
      return {
        permission: effective,
        servicesDisabled: false,
      };
    } catch (error) {
      const normalized = normalizeLocationError(error);
      if (normalized.code === 'services-disabled') {
        return {
          permission: 'unknown',
          servicesDisabled: true,
          error: normalized,
        };
      }
      return {
        permission: 'unknown',
        servicesDisabled: false,
        error: normalized,
      };
    }
  }

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return {
      permission: 'denied',
      servicesDisabled: false,
      error: {
        code: 'unsupported',
        message: 'This browser does not support geolocation.',
      },
    };
  }

  if (
    'permissions' in navigator &&
    typeof navigator.permissions?.query === 'function'
  ) {
    try {
      const result = await navigator.permissions.query({
        name: 'geolocation' as PermissionName,
      });
      return {
        permission: mapCapacitorPermission(result.state),
        servicesDisabled: false,
      };
    } catch {
      return { permission: 'prompt', servicesDisabled: false };
    }
  }

  return { permission: 'prompt', servicesDisabled: false };
}

/**
 * Requests foreground location permissions on native Android (both fine and coarse
 * so Android 12+ Approximate/Precise choice works cleanly). On web, callers trigger
 * permission via `getCurrentDevicePosition`.
 */
export async function requestLocationPermission(): Promise<PermissionCheckResult> {
  if (!isNativePlatform()) {
    return checkLocationPermission();
  }

  try {
    const status = await Geolocation.requestPermissions({
      permissions: ['location', 'coarseLocation'],
    });
    const effective =
      status.location === 'granted' || status.coarseLocation === 'granted'
        ? 'granted'
        : status.location === 'denied' && status.coarseLocation === 'denied'
          ? 'denied'
          : mapCapacitorPermission(status.location);
    return {
      permission: effective,
      servicesDisabled: false,
    };
  } catch (error) {
    const normalized = normalizeLocationError(error);
    return {
      permission:
        normalized.code === 'permission-permanently-denied'
          ? 'permanently-denied'
          : normalized.code === 'permission-denied'
            ? 'denied'
            : 'unknown',
      servicesDisabled: normalized.code === 'services-disabled',
      error: normalized,
    };
  }
}

/**
 * Acquires a single genuine device GPS/location fix via Capacitor Geolocation.
 * Never fabricates or falls back to hardcoded coordinates.
 */
export async function getCurrentDevicePosition(
  options: AcquireLocationOptions = {},
): Promise<DeviceLocationFix> {
  try {
    const position = await Geolocation.getCurrentPosition({
      enableHighAccuracy: options.enableHighAccuracy ?? true,
      timeout: options.timeout ?? DEFAULT_ACQUIRE_TIMEOUT_MS,
      maximumAge: options.maximumAge ?? DEFAULT_ACQUIRE_MAX_AGE_MS,
      enableLocationFallback: true,
    });
    const normalized = normalizePosition(position);
    if (!normalized) {
      throw {
        code: 'position-unavailable',
        message: 'Device returned invalid location coordinates.',
      };
    }
    return normalized;
  } catch (error) {
    throw normalizeLocationError(error);
  }
}

/**
 * Subscribes to foreground location updates for live map display.
 * Structured so active session recording can consume the same underlying
 * Capacitor watch stream in a later phase (foreground only; no background service).
 */
export async function watchDevicePosition(
  onFix: (fix: DeviceLocationFix) => void,
  onError: (error: LocationError) => void,
  options: WatchLocationOptions = {},
): Promise<LocationWatchHandle> {
  let active = true;
  let watchId: string | null = null;

  try {
    watchId = await Geolocation.watchPosition(
      {
        enableHighAccuracy: options.enableHighAccuracy ?? true,
        timeout: options.timeout ?? DEFAULT_ACQUIRE_TIMEOUT_MS,
        maximumAge: options.maximumAge ?? 3000,
        interval: options.interval ?? DEFAULT_WATCH_INTERVAL_MS,
        minimumUpdateInterval:
          options.minimumUpdateInterval ?? DEFAULT_WATCH_MIN_INTERVAL_MS,
        enableLocationFallback: true,
      },
      (position, err) => {
        if (!active) return;
        if (err) {
          onError(normalizeLocationError(err));
          return;
        }
        if (!position) return;
        const normalized = normalizePosition(position);
        if (normalized) {
          onFix(normalized);
        }
      },
    );
  } catch (error) {
    onError(normalizeLocationError(error));
  }

  return {
    stop: async () => {
      active = false;
      if (watchId !== null) {
        const idToClear = watchId;
        watchId = null;
        try {
          await Geolocation.clearWatch({ id: idToClear });
        } catch {
          // Ignore clear errors during teardown
        }
      }
    },
  };
}
