export const FIELD_PIN_SCHEMA_VERSION = 3;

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

export function generateFieldPinId(prefix: FieldPinKind): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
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
}): boolean {
  const hasNote = Boolean(parts.note && parts.note.trim().length > 0);
  const hasContact = sanitizeContact(parts.contact) !== null;
  return hasNote || hasContact || Boolean(parts.hasPhoto);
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

  return {
    id: generateFieldPinId('waypoint'),
    schemaVersion: FIELD_PIN_SCHEMA_VERSION,
    kind: 'waypoint',
    title: trimmedName || 'Waypoint',
    note: null,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters:
      typeof input.accuracyMeters === 'number' &&
      Number.isFinite(input.accuracyMeters)
        ? input.accuracyMeters
        : null,
    locationSource: input.locationSource,
    createdAt: now,
    updatedAt: now,
    sessionId: input.sessionId ?? null,
    contact: null,
    photo: null,
    syncStatus: 'not-synced',
  };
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

  return {
    id: generateFieldPinId('observation'),
    schemaVersion: FIELD_PIN_SCHEMA_VERSION,
    kind: 'observation',
    title: trimmedTitle.slice(0, 100),
    note: trimmedNote ? trimmedNote.slice(0, 1000) : null,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters:
      typeof input.accuracyMeters === 'number' &&
      Number.isFinite(input.accuracyMeters)
        ? input.accuracyMeters
        : null,
    locationSource: input.locationSource,
    createdAt: now,
    updatedAt: now,
    sessionId: input.sessionId ?? null,
    contact: null,
    photo: null,
    syncStatus: 'not-synced',
  };
}

export function createQuickCapturePin(input: {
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

  if (!hasQuickCaptureContent({ note: trimmedNote, contact: cleanContact, hasPhoto })) {
    throw new Error('Add a note, contact, or photograph before submitting.');
  }

  const now = input.now ?? Date.now();
  const pinId = generateFieldPinId('quick-capture');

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
  }

  const pin: FieldPinRecord = {
    id: pinId,
    schemaVersion: FIELD_PIN_SCHEMA_VERSION,
    kind: 'quick-capture',
    title,
    note: trimmedNote,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters:
      typeof input.accuracyMeters === 'number' &&
      Number.isFinite(input.accuracyMeters)
        ? input.accuracyMeters
        : null,
    locationSource: 'device-gps',
    createdAt: now,
    updatedAt: now,
    sessionId: input.sessionId,
    contact: cleanContact,
    photo: photoRef,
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
    accuracyMeters:
      typeof c.accuracyMeters === 'number' && Number.isFinite(c.accuracyMeters)
        ? c.accuracyMeters
        : null,
    locationSource: c.locationSource === 'map-pick' ? 'map-pick' : 'device-gps',
    createdAt,
    updatedAt:
      typeof c.updatedAt === 'number' && Number.isFinite(c.updatedAt)
        ? c.updatedAt
        : createdAt,
    sessionId:
      typeof c.sessionId === 'string' && c.sessionId.trim()
        ? c.sessionId.trim()
        : null,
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
