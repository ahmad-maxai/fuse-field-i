import { useCallback, useEffect, useRef, useState } from 'react';
import {
  checkLocationPermission,
  getCurrentDevicePosition,
  isNativePlatform,
  normalizeLocationError,
  requestLocationPermission,
  watchDevicePosition,
  type DeviceLocationFix,
  type LocationError,
  type LocationPermissionState,
  type LocationServiceStatus,
  type LocationWatchHandle,
} from '../services/locationService';

const PROMPTED_STORAGE_KEY = 'fieldi-location-prompted-v1';

function hasAlreadyAutoPrompted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(PROMPTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function markAutoPrompted(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROMPTED_STORAGE_KEY, '1');
  } catch {
    // Ignore storage restrictions
  }
}

export interface UseDeviceLocationResult {
  status: LocationServiceStatus;
  permission: LocationPermissionState;
  position: DeviceLocationFix | null;
  error: LocationError | null;
  isWatching: boolean;
  /** Attempts to acquire a fresh real fix (or prompts once if not permanently denied) and returns it. */
  locateNow: () => Promise<DeviceLocationFix | null>;
  /** Dismisses transient error notices while preserving permission state. */
  dismissNotice: () => void;
  noticeDismissed: boolean;
}

/**
 * Manages foreground device location acquisition, permission states, and live
 * updates for the Map workspace. Automatically starts tracking once permission
 * is granted without repeatedly nagging after denial.
 */
export function useDeviceLocation(): UseDeviceLocationResult {
  const [status, setStatus] = useState<LocationServiceStatus>('idle');
  const [permission, setPermission] =
    useState<LocationPermissionState>('unknown');
  const [position, setPosition] = useState<DeviceLocationFix | null>(null);
  const [error, setError] = useState<LocationError | null>(null);
  const [isWatching, setIsWatching] = useState(false);
  const [noticeDismissed, setNoticeDismissed] = useState(false);

  const watchHandleRef = useRef<LocationWatchHandle | null>(null);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  const stopWatch = useCallback(async () => {
    const handle = watchHandleRef.current;
    watchHandleRef.current = null;
    if (handle) {
      await handle.stop();
    }
    if (mountedRef.current) {
      setIsWatching(false);
    }
  }, []);

  const applyError = useCallback(
    (nextError: LocationError) => {
      if (!mountedRef.current) return;
      setError(nextError);
      setNoticeDismissed(false);

      if (nextError.code === 'services-disabled') {
        setStatus('services-disabled');
      } else if (nextError.code === 'permission-permanently-denied') {
        setPermission('permanently-denied');
        setStatus('permission-permanently-denied');
      } else if (nextError.code === 'permission-denied') {
        setPermission((prev) =>
          prev === 'permanently-denied' ? 'permanently-denied' : 'denied',
        );
        setStatus('permission-denied');
      } else {
        setStatus((prev) => (prev === 'ready' ? 'ready' : 'error'));
      }
    },
    [],
  );

  const startWatch = useCallback(async () => {
    if (watchHandleRef.current || !mountedRef.current) return;
    const handle = await watchDevicePosition(
      (fix) => {
        if (!mountedRef.current) return;
        setPosition(fix);
        setError(null);
        setPermission('granted');
        setStatus('ready');
      },
      (watchErr) => {
        if (!mountedRef.current) return;
        if (
          watchErr.code === 'permission-denied' ||
          watchErr.code === 'permission-permanently-denied' ||
          watchErr.code === 'services-disabled'
        ) {
          void stopWatch();
        }
        applyError(watchErr);
      },
    );
    if (!mountedRef.current) {
      await handle.stop();
      return;
    }
    watchHandleRef.current = handle;
    setIsWatching(true);
  }, [applyError, stopWatch]);

  const acquireOnceAndWatch = useCallback(
    async (userInitiated: boolean): Promise<DeviceLocationFix | null> => {
      if (inFlightRef.current) return position;
      inFlightRef.current = true;
      setNoticeDismissed(false);
      setStatus((prev) => (prev === 'ready' && !userInitiated ? prev : 'acquiring'));
      setError(null);

      try {
        const fix = await getCurrentDevicePosition({
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: userInitiated ? 2000 : 5000,
        });
        if (!mountedRef.current) return null;
        setPosition(fix);
        setPermission('granted');
        setError(null);
        setStatus('ready');
        void startWatch();
        return fix;
      } catch (rawErr) {
        const normalized = normalizeLocationError(rawErr);
        // On Android, if permission was previously denied and user explicitly taps
        // locate again, escalate status so UI guides them to App Settings rather
        // than looping endlessly on system prompts.
        if (
          normalized.code === 'permission-denied' &&
          userInitiated &&
          hasAlreadyAutoPrompted() &&
          isNativePlatform()
        ) {
          applyError({
            code: 'permission-permanently-denied',
            message:
              'Location permission is disabled. Enable Location for FIELD-I in Android App Settings.',
          });
        } else {
          applyError(normalized);
        }
        return null;
      } finally {
        inFlightRef.current = false;
      }
    },
    [applyError, position, startWatch],
  );

  // Automatic foreground initialization (checks permission first; avoids repeated prompts)
  useEffect(() => {
    mountedRef.current = true;

    async function bootstrap() {
      setStatus('checking-permission');
      const check = await checkLocationPermission();
      if (!mountedRef.current) return;

      if (check.servicesDisabled && check.error) {
        applyError(check.error);
        return;
      }

      if (check.error?.code === 'unsupported') {
        setPermission('denied');
        applyError(check.error);
        return;
      }

      setPermission(check.permission);

      if (check.permission === 'granted') {
        await acquireOnceAndWatch(false);
        return;
      }

      if (check.permission === 'denied') {
        applyError({
          code: 'permission-denied',
          message:
            'Location permission was denied. Allow location access to center the map on your real position.',
        });
        return;
      }

      if (check.permission === 'prompt' && !hasAlreadyAutoPrompted()) {
        markAutoPrompted();
        if (isNativePlatform()) {
          const req = await requestLocationPermission();
          if (!mountedRef.current) return;
          if (req.servicesDisabled && req.error) {
            applyError(req.error);
            return;
          }
          setPermission(req.permission);
          if (req.permission === 'granted') {
            await acquireOnceAndWatch(false);
          } else {
            applyError(
              req.error ?? {
                code:
                  req.permission === 'permanently-denied'
                    ? 'permission-permanently-denied'
                    : 'permission-denied',
                message:
                  req.permission === 'permanently-denied'
                    ? 'Location permission is permanently denied. Enable Location for FIELD-I in Android App Settings.'
                    : 'Location permission was denied. Allow location access to center the map on your real position.',
              },
            );
          }
        } else {
          await acquireOnceAndWatch(false);
        }
        return;
      }

      // Already prompted previously without grant — stay calm without nagging
      setStatus('permission-denied');
      setError({
        code: 'permission-denied',
        message:
          'Location access is off. Tap the locate button to try enabling your current position.',
      });
    }

    void bootstrap();

    return () => {
      mountedRef.current = false;
      void stopWatch();
    };
    // Intentionally run once on mount; manual retries go through locateNow()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const locateNow = useCallback(async (): Promise<DeviceLocationFix | null> => {
    setNoticeDismissed(false);

    if (permission === 'permanently-denied') {
      // Re-check silently in case the user enabled permission inside Android Settings
      const recheck = await checkLocationPermission();
      if (!mountedRef.current) return null;
      if (recheck.servicesDisabled && recheck.error) {
        applyError(recheck.error);
        return null;
      }
      if (recheck.permission === 'granted') {
        setPermission('granted');
        return acquireOnceAndWatch(true);
      }
      setStatus('permission-permanently-denied');
      setError({
        code: 'permission-permanently-denied',
        message:
          'Location permission is permanently denied. Enable Location for FIELD-I in Android App Settings, then return and tap Retry.',
      });
      return null;
    }

    const check = await checkLocationPermission();
    if (!mountedRef.current) return null;

    if (check.servicesDisabled && check.error) {
      applyError(check.error);
      return null;
    }

    if (check.permission === 'granted') {
      setPermission('granted');
      return acquireOnceAndWatch(true);
    }

    if (isNativePlatform()) {
      markAutoPrompted();
      const req = await requestLocationPermission();
      if (!mountedRef.current) return null;
      if (req.servicesDisabled && req.error) {
        applyError(req.error);
        return null;
      }
      setPermission(req.permission);
      if (req.permission === 'granted') {
        return acquireOnceAndWatch(true);
      }
      applyError(
        req.error ?? {
          code: 'permission-permanently-denied',
          message:
            'Location permission is disabled. Enable Location for FIELD-I in Android App Settings.',
        },
      );
      return null;
    }

    // Web platform: trigger browser prompt / acquire once
    return acquireOnceAndWatch(true);
  }, [acquireOnceAndWatch, applyError, permission]);

  const dismissNotice = useCallback(() => {
    setNoticeDismissed(true);
  }, []);

  return {
    status,
    permission,
    position,
    error,
    isWatching,
    locateNow,
    dismissNotice,
    noticeDismissed,
  };
}
