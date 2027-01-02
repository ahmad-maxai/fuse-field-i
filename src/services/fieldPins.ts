export const FIELD_PIN_SCHEMA_VERSION = 4;

export type FieldPinKind = 'waypoint' | 'observation' | 'quick-capture';

export type FieldPinLocationSource = 'device-gps' | 'map-pick';

export interface FieldPinContact {
  name: string;
  phone: string;
  details?: string;
  source: 'manual' | 'device-picker';
}

export interface FieldPinPhotoRef {
  photoId: string;
  mimeType: string;
  byteSize: number;
  capturedAt: number;
  nativePath?: string | null;
}

export interface StoredPinPhoto {
  id: string;
  pinId: string;
  mimeType: string;
  dataUrl: string;
  byteSize: number;
  capturedAt: number;
}

/**
 * Individual field-reported Potential Users (P.U.) observation.
 *
 * Designed for future House Clusters spatial aggregation:
 * - Preserves original coordinates and session/pin links.
 * - Uses a unique stable `id` so future aggregation avoids double-counting.
 * - Explicitly tagged as `recordType: 'pu-observation'` so individual estimates
 *   stay distinguishable from aggregated cluster totals.
 * - Never interpreted as confirmed registered users, residents, or subscribers.
 */
export interface PotentialUsersObservation {
  id: string;
  recordType: 'pu-observation';
  pinId: string;
  sessionId: string | null;
  estimatedCount: number;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  recordedAt: number;
  clusterId: string | null;
  aggregatedIntoCluster: boolean;
}

export interface FieldPinRecord {
  id: string;
  schemaVersion: number;
  kind: FieldPinKind;
  title: string;
  note: string | null;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  locationSource: FieldPinLocationSource;
  createdAt: number;
  updatedAt: number;
  sessionId: string | null;
  contact: FieldPinContact | null;
  photo: FieldPinPhotoRef | null;
  potentialUsers: number | null;
  puObservation: PotentialUsersObservation | null;
  syncStatus: 'not-synced' | 'syncing' | 'synced' | 'sync-failed';
}

export interface FieldPinGeoJson {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    geometry: {
      type: 'Point';
      coordinates: [number, number];
    };
    properties: {
      pinId: string;
      kind: FieldPinKind;
      title: string;
      sessionId: string | null;
      hasContact: boolean;
      hasPhoto: boolean;
      hasPu: boolean;
      potentialUsers: number | null;
      createdAt: number;
      isFocused: boolean;
    };
  }>;
}

export function isValidPinCoordinates(
  lat: unknown,
  lng: unknown,
): lat is number {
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

/**
 * Validates and parses a positive whole-number Potential Users (P.U.) estimate.
 * Rejects empty values, zero, negatives, decimals, and non-numeric strings.
 */
export function parsePotentialUsersInput(
  raw: string | number | null | undefined,
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw) || raw < 1 || !Number.isFinite(raw)) return null;
    return raw;
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return null;
  return parsed;
}

export function generateFieldPinId(prefix: FieldPinKind): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function buildPotentialUsersObservation(input: {
  id?: string;
  pinId: string;
  sessionId: string | null;
  estimatedCount: number;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  recordedAt: number;
}): PotentialUsersObservation {
  if (!Number.isInteger(input.estimatedCount) || input.estimatedCount < 1) {
    throw new Error(
      'Potential Users (P.U.) must be a positive whole number greater than zero.',
    );
  }
  if (!isValidPinCoordinates(input.latitude, input.longitude)) {
    throw new Error(
      'Valid geographic coordinates are required for a P.U. observation.',
    );
  }
  return {
    id: input.id?.trim() || `pu-${input.pinId}`,
    recordType: 'pu-observation',
    pinId: input.pinId,
    sessionId: input.sessionId,
    estimatedCount: input.estimatedCount,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters: input.accuracyMeters,
    recordedAt: input.recordedAt,
    clusterId: null,
    aggregatedIntoCluster: false,
  };
}

export function sanitizeContact(
  input: Partial<FieldPinContact> | null | undefined,
): FieldPinContact | null {
  if (!input) return null;
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
  const details =
    typeof input.details === 'string' && input.details.trim()
      ? input.details.trim()
      : undefined;
  if (!name && !phone && !details) return null;
  return {
    name,
    phone,
    details,
    source: input.source === 'device-picker' ? 'device-picker' : 'manual',
  };
}

export function hasQuickCaptureContent(parts: {
  note?: string | null;
  contact?: Partial<FieldPinContact> | null;
  hasPhoto?: boolean;
  potentialUsers?: number | string | null;
}): boolean {
  const hasNote = Boolean(parts.note && parts.note.trim().length > 0);
  const hasContact = sanitizeContact(parts.contact) !== null;
  const hasPu = parsePotentialUsersInput(parts.potentialUsers) !== null;
  return hasNote || hasContact || Boolean(parts.hasPhoto) || hasPu;
}

function buildBaseFieldPinRecord(input: {
  id: string;
  kind: FieldPinKind;
  title: string;
  note: string | null;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  locationSource: FieldPinLocationSource;
  sessionId?: string | null;
  now: number;
}): FieldPinRecord {
  return {
    id: input.id,
    schemaVersion: FIELD_PIN_SCHEMA_VERSION,
    kind: input.kind,
    title: input.title,
    note: input.note,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters:
      typeof input.accuracyMeters === 'number' &&
      Number.isFinite(input.accuracyMeters)
        ? input.accuracyMeters
        : null,
    locationSource: input.locationSource,
    createdAt: input.now,
    updatedAt: input.now,
    sessionId: input.sessionId ?? null,
    contact: null,
    photo: null,
    potentialUsers: null,
    puObservation: null,
    syncStatus: 'not-synced',
  };
}

export function createWaypointPin(input: {
  name?: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  locationSource: FieldPinLocationSource;
  sessionId?: string | null;
  now?: number;
}): FieldPinRecord {
  if (!isValidPinCoordinates(input.latitude, input.longitude)) {
    throw new Error('Valid geographic coordinates are required to save a waypoint.');
  }
  const now = input.now ?? Date.now();
  const trimmedName = input.name?.trim();

  return buildBaseFieldPinRecord({
    id: generateFieldPinId('waypoint'),
    kind: 'waypoint',
    title: trimmedName || 'Waypoint',
    note: null,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters: input.accuracyMeters,
    locationSource: input.locationSource,
    sessionId: input.sessionId,
    now,
  });
}

export function createObservationPin(input: {
  title: string;
  note?: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  locationSource: FieldPinLocationSource;
  sessionId?: string | null;
  now?: number;
}): FieldPinRecord {
  if (!isValidPinCoordinates(input.latitude, input.longitude)) {
    throw new Error(
      'Valid geographic coordinates are required to save a field observation.',
    );
  }
  const trimmedTitle = input.title.trim();
  if (!trimmedTitle) {
    throw new Error('Please enter a title or label for the observation.');
  }
  const now = input.now ?? Date.now();
  const trimmedNote = input.note?.trim() || null;

  return buildBaseFieldPinRecord({
    id: generateFieldPinId('observation'),
    kind: 'observation',
    title: trimmedTitle.slice(0, 100),
    note: trimmedNote ? trimmedNote.slice(0, 1000) : null,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters: input.accuracyMeters,
    locationSource: input.locationSource,
    sessionId: input.sessionId,
    now,
  });
}

export function createQuickCapturePin(input: {
  id?: string;
  note?: string;
  contact?: Partial<FieldPinContact> | null;
  photoData?: {
    mimeType: string;
    dataUrl: string;
    byteSize: number;
    capturedAt: number;
    nativePath?: string | null;
  } | null;
  potentialUsers?: number | string | null;
  puObservationId?: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  sessionId: string;
  now?: number;
}): { pin: FieldPinRecord; storedPhoto: StoredPinPhoto | null } {
  if (!isValidPinCoordinates(input.latitude, input.longitude)) {
    throw new Error(
      'Valid device GPS coordinates are required before submitting a georeferenced capture.',
    );
  }
  if (!input.sessionId || !input.sessionId.trim()) {
    throw new Error('An active session is required for Session Quick Capture.');
  }

  const trimmedNote = input.note?.trim() || null;
  const cleanContact = sanitizeContact(input.contact);
  const hasPhoto = Boolean(input.photoData?.dataUrl);

  let validatedPu: number | null = null;
  if (
    input.potentialUsers !== null &&
    input.potentialUsers !== undefined &&
    String(input.potentialUsers).trim() !== ''
  ) {
    validatedPu = parsePotentialUsersInput(input.potentialUsers);
    if (validatedPu === null) {
      throw new Error(
        'Potential Users (P.U.) must be a positive whole number.',
      );
    }
  }

  if (
    !hasQuickCaptureContent({
      note: trimmedNote,
      contact: cleanContact,
      hasPhoto,
      potentialUsers: validatedPu,
    })
  ) {
    throw new Error(
      'Add a note, contact, photograph, or Potential Users (P.U.) count before submitting.',
    );
  }

  const now = input.now ?? Date.now();
  const pinId = input.id?.trim() || generateFieldPinId('quick-capture');
  const accuracy =
    typeof input.accuracyMeters === 'number' &&
    Number.isFinite(input.accuracyMeters)
      ? input.accuracyMeters
      : null;

  let photoRef: FieldPinPhotoRef | null = null;
  let storedPhoto: StoredPinPhoto | null = null;
  if (input.photoData && input.photoData.dataUrl) {
    const photoId = `photo-${pinId}`;
    photoRef = {
      photoId,
      mimeType: input.photoData.mimeType || 'image/jpeg',
      byteSize: input.photoData.byteSize,
      capturedAt: input.photoData.capturedAt || now,
      nativePath: input.photoData.nativePath ?? null,
    };
    storedPhoto = {
      id: photoId,
      pinId,
      mimeType: photoRef.mimeType,
      dataUrl: input.photoData.dataUrl,
      byteSize: photoRef.byteSize,
      capturedAt: photoRef.capturedAt,
    };
  }

  const puObservation =
    validatedPu !== null
      ? buildPotentialUsersObservation({
          id: input.puObservationId,
          pinId,
          sessionId: input.sessionId.trim(),
          estimatedCount: validatedPu,
          latitude: input.latitude,
          longitude: input.longitude,
          accuracyMeters: accuracy,
          recordedAt: now,
        })
      : null;

  let title = 'Quick Capture';
  if (trimmedNote) {
    title =
      trimmedNote.length > 48
        ? `${trimmedNote.slice(0, 45)}…`
        : trimmedNote;
  } else if (cleanContact?.name) {
    title = cleanContact.name;
  } else if (cleanContact?.phone) {
    title = cleanContact.phone;
  } else if (hasPhoto) {
    title = 'Captured Photo';
  } else if (validatedPu !== null) {
    title = `P.U.: ${validatedPu} estimated`;
  }

  const pin: FieldPinRecord = {
    id: pinId,
    schemaVersion: FIELD_PIN_SCHEMA_VERSION,
    kind: 'quick-capture',
    title,
    note: trimmedNote,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters: accuracy,
    locationSource: 'device-gps',
    createdAt: now,
    updatedAt: now,
    sessionId: input.sessionId.trim(),
    contact: cleanContact,
    photo: photoRef,
    potentialUsers: validatedPu,
    puObservation,
    syncStatus: 'not-synced',
  };

  return { pin, storedPhoto };
}

export function normalizeStoredFieldPin(raw: unknown): FieldPinRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Partial<FieldPinRecord>;
  if (typeof c.id !== 'string' || !c.id.trim()) return null;
  if (!isValidPinCoordinates(c.latitude, c.longitude)) return null;
  const lat = c.latitude;
  const lng = c.longitude as number;

  const kind: FieldPinKind =
    c.kind === 'waypoint' || c.kind === 'observation' || c.kind === 'quick-capture'
      ? c.kind
      : 'observation';

  const now = Date.now();
  const createdAt =
    typeof c.createdAt === 'number' && Number.isFinite(c.createdAt)
      ? c.createdAt
      : now;
  const accuracyMeters =
    typeof c.accuracyMeters === 'number' && Number.isFinite(c.accuracyMeters)
      ? c.accuracyMeters
      : null;
  const sessionId =
    typeof c.sessionId === 'string' && c.sessionId.trim()
      ? c.sessionId.trim()
      : null;

  const potentialUsers = parsePotentialUsersInput(
    c.potentialUsers ?? c.puObservation?.estimatedCount ?? null,
  );
  const puObservation =
    potentialUsers !== null
      ? buildPotentialUsersObservation({
          id:
            typeof c.puObservation?.id === 'string' && c.puObservation.id.trim()
              ? c.puObservation.id.trim()
              : `pu-${c.id}`,
          pinId: c.id,
          sessionId,
          estimatedCount: potentialUsers,
          latitude: lat,
          longitude: lng,
          accuracyMeters,
          recordedAt:
            typeof c.puObservation?.recordedAt === 'number' &&
            Number.isFinite(c.puObservation.recordedAt)
              ? c.puObservation.recordedAt
              : createdAt,
        })
      : null;

  return {
    id: c.id,
    schemaVersion: FIELD_PIN_SCHEMA_VERSION,
    kind,
    title:
      typeof c.title === 'string' && c.title.trim()
        ? c.title.trim()
        : kind === 'waypoint'
          ? 'Waypoint'
          : kind === 'quick-capture'
            ? 'Quick Capture'
            : 'Observation',
    note: typeof c.note === 'string' && c.note.trim() ? c.note.trim() : null,
    latitude: lat,
    longitude: lng,
    accuracyMeters,
    locationSource: c.locationSource === 'map-pick' ? 'map-pick' : 'device-gps',
    createdAt,
    updatedAt:
      typeof c.updatedAt === 'number' && Number.isFinite(c.updatedAt)
        ? c.updatedAt
        : createdAt,
    sessionId,
    contact: sanitizeContact(c.contact),
    photo:
      c.photo &&
      typeof c.photo === 'object' &&
      typeof c.photo.photoId === 'string' &&
      c.photo.photoId.trim()
        ? {
            photoId: c.photo.photoId,
            mimeType:
              typeof c.photo.mimeType === 'string'
                ? c.photo.mimeType
                : 'image/jpeg',
            byteSize:
              typeof c.photo.byteSize === 'number' &&
              Number.isFinite(c.photo.byteSize)
                ? Math.max(0, c.photo.byteSize)
                : 0,
            capturedAt:
              typeof c.photo.capturedAt === 'number' &&
              Number.isFinite(c.photo.capturedAt)
                ? c.photo.capturedAt
                : createdAt,
            nativePath:
              typeof c.photo.nativePath === 'string' ? c.photo.nativePath : null,
          }
        : null,
    potentialUsers,
    puObservation,
    syncStatus:
      c.syncStatus === 'syncing' ||
      c.syncStatus === 'synced' ||
      c.syncStatus === 'sync-failed'
        ? c.syncStatus
        : 'not-synced',
  };
}

export function buildFieldPinsGeoJson(
  pins: readonly FieldPinRecord[],
  focusedPinId: string | null = null,
): FieldPinGeoJson {
  return {
    type: 'FeatureCollection',
    features: pins.map((pin) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [pin.longitude, pin.latitude],
      },
      properties: {
        pinId: pin.id,
        kind: pin.kind,
        title: pin.title,
        sessionId: pin.sessionId,
        hasContact: pin.contact !== null,
        hasPhoto: pin.photo !== null,
        hasPu: pin.potentialUsers !== null,
        potentialUsers: pin.potentialUsers,
        createdAt: pin.createdAt,
        isFocused: focusedPinId === pin.id,
      },
    })),
  };
}

export function getFieldPinKindLabel(kind: FieldPinKind): string {
  switch (kind) {
    case 'waypoint':
      return 'Waypoint';
    case 'observation':
      return 'Observation';
    case 'quick-capture':
      return 'Quick Capture';
  }
}

export function formatCoordinates(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lng).toFixed(5)}° ${lngDir}`;
}
