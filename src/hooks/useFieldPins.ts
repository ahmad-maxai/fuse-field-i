import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildFieldPinsGeoJson,
  createObservationPin,
  createQuickCapturePin,
  createWaypointPin,
  type FieldPinContact,
  type FieldPinGeoJson,
  type FieldPinLocationSource,
  type FieldPinRecord,
} from '../services/fieldPins';
import {
  loadAllFieldPins,
  loadPinPhotoData,
  saveFieldPin,
} from '../services/sessionStorage';

export interface CreateWaypointInput {
  name?: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  locationSource: FieldPinLocationSource;
  sessionId?: string | null;
}

export interface CreateObservationInput {
  title: string;
  note?: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  locationSource: FieldPinLocationSource;
  sessionId?: string | null;
}

export interface CreateQuickCaptureInput {
  note?: string;
  contact?: Partial<FieldPinContact> | null;
  photoData?: {
    mimeType: string;
    dataUrl: string;
    byteSize: number;
    capturedAt: number;
    nativePath?: string | null;
  } | null;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  sessionId: string;
}

export interface UseFieldPinsResult {
  pins: readonly FieldPinRecord[];
  isLoaded: boolean;
  storageError: string | null;
  pinsGeoJson: FieldPinGeoJson;
  focusedPinId: string | null;
  setFocusedPinId: (id: string | null) => void;
  retryLoad: () => Promise<void>;
  dismissStorageError: () => void;
  createWaypoint: (input: CreateWaypointInput) => Promise<FieldPinRecord>;
  createObservation: (input: CreateObservationInput) => Promise<FieldPinRecord>;
  createQuickCapture: (
    input: CreateQuickCaptureInput,
  ) => Promise<FieldPinRecord>;
  getPhotoDataUrl: (photoId: string) => Promise<string | null>;
}

export function useFieldPins(): UseFieldPinsResult {
  const [pins, setPins] = useState<readonly FieldPinRecord[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [focusedPinId, setFocusedPinId] = useState<string | null>(null);
  const photoCacheRef = useRef<Map<string, string>>(new Map());
  const mountedRef = useRef(true);

  const loadPins = useCallback(async () => {
    try {
      const records = await loadAllFieldPins();
      if (!mountedRef.current) return;
      setPins(records);
      setStorageError(null);
      setIsLoaded(true);
    } catch (error) {
      if (!mountedRef.current) return;
      setStorageError(
        error instanceof Error
          ? error.message
          : 'Unable to load saved field pins from local storage.',
      );
      setIsLoaded(true);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadPins();
    return () => {
      mountedRef.current = false;
    };
  }, [loadPins]);

  const dismissStorageError = useCallback(() => {
    setStorageError(null);
  }, []);

  const createWaypoint = useCallback(
    async (input: CreateWaypointInput): Promise<FieldPinRecord> => {
      const record = createWaypointPin(input);
      try {
        await saveFieldPin(record, null);
        if (mountedRef.current) {
          setPins((prev) => [record, ...prev]);
          setStorageError(null);
        }
        return record;
      } catch (error) {
        const msg =
          error instanceof Error
            ? error.message
            : 'Failed to persist waypoint locally.';
        if (mountedRef.current) setStorageError(msg);
        throw error;
      }
    },
    [],
  );

  const createObservation = useCallback(
    async (input: CreateObservationInput): Promise<FieldPinRecord> => {
      const record = createObservationPin(input);
      try {
        await saveFieldPin(record, null);
        if (mountedRef.current) {
          setPins((prev) => [record, ...prev]);
          setStorageError(null);
        }
        return record;
      } catch (error) {
        const msg =
          error instanceof Error
            ? error.message
            : 'Failed to persist field observation locally.';
        if (mountedRef.current) setStorageError(msg);
        throw error;
      }
    },
    [],
  );

  const createQuickCapture = useCallback(
    async (input: CreateQuickCaptureInput): Promise<FieldPinRecord> => {
      const { pin, storedPhoto } = createQuickCapturePin(input);
      try {
        await saveFieldPin(pin, storedPhoto);
        if (storedPhoto) {
          photoCacheRef.current.set(storedPhoto.id, storedPhoto.dataUrl);
        }
        if (mountedRef.current) {
          setPins((prev) => [pin, ...prev]);
          setStorageError(null);
        }
        return pin;
      } catch (error) {
        const msg =
          error instanceof Error
            ? error.message
            : 'Failed to persist Quick Capture locally.';
        if (mountedRef.current) setStorageError(msg);
        throw error;
      }
    },
    [],
  );

  const getPhotoDataUrl = useCallback(
    async (photoId: string): Promise<string | null> => {
      const cached = photoCacheRef.current.get(photoId);
      if (cached) return cached;
      try {
        const stored = await loadPinPhotoData(photoId);
        if (!stored?.dataUrl) return null;
        photoCacheRef.current.set(photoId, stored.dataUrl);
        return stored.dataUrl;
      } catch {
        return null;
      }
    },
    [],
  );

  const pinsGeoJson = useMemo(
    () => buildFieldPinsGeoJson(pins, focusedPinId),
    [pins, focusedPinId],
  );

  return {
    pins,
    isLoaded,
    storageError,
    pinsGeoJson,
    focusedPinId,
    setFocusedPinId,
    retryLoad: loadPins,
    dismissStorageError,
    createWaypoint,
    createObservation,
    createQuickCapture,
    getPhotoDataUrl,
  };
}
