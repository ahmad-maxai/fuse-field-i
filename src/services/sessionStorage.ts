import {
  normalizeStoredGpsSample,
  type GpsSample,
} from './gpsRecording';
import {
  canDeleteSession,
  normalizeStoredSessionRecord,
  SESSION_SCHEMA_VERSION,
  type SessionRecord,
} from './sessionLifecycle';

export const SESSION_DB_NAME = 'fieldi-sessions-db';
export const SESSION_DB_VERSION = SESSION_SCHEMA_VERSION;

const SESSIONS_STORE = 'sessions';
const GPS_SAMPLES_STORE = 'gpsSamples';
const META_STORE = 'meta';
const SCHEMA_META_KEY = 'schema';

export type SessionStorageErrorCode =
  | 'unavailable'
  | 'open-failed'
  | 'read-failed'
  | 'write-failed'
  | 'delete-refused'
  | 'validation-failed';

export class SessionStorageError extends Error {
  readonly code: SessionStorageErrorCode;

  constructor(code: SessionStorageErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'SessionStorageError';
    this.code = code;
    if (cause !== undefined) {
      (this as { cause?: unknown }).cause = cause;
    }
  }
}

export interface SessionStorageMeta {
  key: string;
  version: number;
  migratedAt: number;
}

function getIndexedDbFactory(): IDBFactory {
  if (typeof globalThis === 'undefined' || !globalThis.indexedDB) {
    throw new SessionStorageError(
      'unavailable',
      'Local on-device storage (IndexedDB) is unavailable in this environment.',
    );
  }
  return globalThis.indexedDB;
}

/**
 * Runs additive, non-destructive schema migrations inside IndexedDB's
 * version-change transaction so existing session records are never lost.
 */
function runSchemaMigrations(
  db: IDBDatabase,
  transaction: IDBTransaction,
  oldVersion: number,
  newVersion: number,
): void {
  if (oldVersion < 1) {
    const sessionsStore = db.createObjectStore(SESSIONS_STORE, {
      keyPath: 'id',
    });
    sessionsStore.createIndex('status', 'status', { unique: false });
    sessionsStore.createIndex('createdAt', 'createdAt', { unique: false });
    sessionsStore.createIndex('syncStatus', 'syncStatus', { unique: false });

    db.createObjectStore(META_STORE, { keyPath: 'key' });
  }

  if (oldVersion < 2 && !db.objectStoreNames.contains(GPS_SAMPLES_STORE)) {
    const samplesStore = db.createObjectStore(GPS_SAMPLES_STORE, {
      keyPath: 'id',
    });
    samplesStore.createIndex('bySession', 'sessionId', { unique: false });
    samplesStore.createIndex(
      'bySessionTimestamp',
      ['sessionId', 'timestamp'],
      { unique: false },
    );
  }

  // Record current schema version atomically within the upgrade transaction.
  if (transaction.objectStoreNames.contains(META_STORE)) {
    const metaStore = transaction.objectStore(META_STORE);
    const meta: SessionStorageMeta = {
      key: SCHEMA_META_KEY,
      version: newVersion,
      migratedAt: Date.now(),
    };
    metaStore.put(meta);
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openSessionDatabase(): Promise<IDBDatabase> {
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let factory: IDBFactory;
    try {
      factory = getIndexedDbFactory();
    } catch (error) {
      dbPromise = null;
      reject(error);
      return;
    }

    const request = factory.open(SESSION_DB_NAME, SESSION_DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      const tx = request.transaction;
      if (!tx) return;
      const nextVersion = event.newVersion ?? SESSION_DB_VERSION;
      runSchemaMigrations(db, tx, event.oldVersion, nextVersion);
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(
        new SessionStorageError(
          'open-failed',
          'Could not open local session storage. Existing data was not modified.',
          request.error,
        ),
      );
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(
        new SessionStorageError(
          'open-failed',
          'Local session storage upgrade is blocked by another open view.',
        ),
      );
    };
  });

  return dbPromise;
}

/**
 * Resets cached database connection handle (used by tests to simulate app restarts).
 */
export async function resetSessionDatabaseConnection(): Promise<void> {
  if (!dbPromise) return;
  try {
    const db = await dbPromise;
    db.close();
  } catch {
    // Ignore already-closed or failed handle
  } finally {
    dbPromise = null;
  }
}

export async function loadAllSessions(): Promise<SessionRecord[]> {
  const db = await openSessionDatabase();

  return new Promise<SessionRecord[]>((resolve, reject) => {
    const tx = db.transaction(SESSIONS_STORE, 'readonly');
    const store = tx.objectStore(SESSIONS_STORE);
    const request = store.getAll();

    request.onsuccess = () => {
      const rawItems = Array.isArray(request.result) ? request.result : [];
      const records: SessionRecord[] = [];
      for (const item of rawItems) {
        const normalized = normalizeStoredSessionRecord(item);
        if (normalized) {
          records.push(normalized);
        }
      }
      records.sort((a, b) => b.createdAt - a.createdAt);
      resolve(records);
    };

    request.onerror = () => {
      reject(
        new SessionStorageError(
          'read-failed',
          'Failed to read saved sessions from local storage.',
          request.error,
        ),
      );
    };

    tx.onerror = () => {
      reject(
        new SessionStorageError(
          'read-failed',
          'Local session storage read transaction failed.',
          tx.error,
        ),
      );
    };
  });
}

export async function saveSession(session: SessionRecord): Promise<void> {
  if (!session.id || !session.title.trim()) {
    throw new SessionStorageError(
      'validation-failed',
      'Cannot save a session without a valid ID and title.',
    );
  }

  const db = await openSessionDatabase();

  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SESSIONS_STORE, 'readwrite');
    const store = tx.objectStore(SESSIONS_STORE);
    const request = store.put(session);

    request.onerror = () => {
      reject(
        new SessionStorageError(
          'write-failed',
          `Failed to persist session "${session.title}".`,
          request.error,
        ),
      );
    };

    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      reject(
        new SessionStorageError(
          'write-failed',
          `Storage transaction failed while saving "${session.title}".`,
          tx.error,
        ),
      );
    };
    tx.onabort = () => {
      reject(
        new SessionStorageError(
          'write-failed',
          `Storage transaction aborted while saving "${session.title}".`,
          tx.error,
        ),
      );
    };
  });
}

export async function saveSessions(
  sessions: readonly SessionRecord[],
): Promise<void> {
  if (sessions.length === 0) return;

  const db = await openSessionDatabase();

  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SESSIONS_STORE, 'readwrite');
    const store = tx.objectStore(SESSIONS_STORE);

    for (const session of sessions) {
      store.put(session);
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      reject(
        new SessionStorageError(
          'write-failed',
          'Failed to persist updated sessions to local storage.',
          tx.error,
        ),
      );
    };
    tx.onabort = () => {
      reject(
        new SessionStorageError(
          'write-failed',
          'Storage transaction aborted while updating sessions.',
          tx.error,
        ),
      );
    };
  });
}

/**
 * Retention safeguard: only records confirmed as synchronized (`syncStatus === 'synced'`)
 * may be removed. Unsynchronized, draft, active, paused, or interrupted records are
 * strictly protected and will throw `delete-refused`.
 */
export async function deleteSessionIfSynchronized(
  sessionId: string,
): Promise<boolean> {
  const db = await openSessionDatabase();

  return new Promise<boolean>((resolve, reject) => {
    const tx = db.transaction([SESSIONS_STORE, GPS_SAMPLES_STORE], 'readwrite');
    const store = tx.objectStore(SESSIONS_STORE);
    const samplesStore = tx.objectStore(GPS_SAMPLES_STORE);
    const getRequest = store.get(sessionId);
    let refusedError: SessionStorageError | null = null;
    let deleted = false;

    getRequest.onsuccess = () => {
      const normalized = normalizeStoredSessionRecord(getRequest.result);
      if (!normalized) {
        return;
      }

      if (!canDeleteSession(normalized)) {
        refusedError = new SessionStorageError(
          'delete-refused',
          `Cannot delete "${normalized.title}" because it has not been synchronized.`,
        );
        tx.abort();
        return;
      }

      const deleteRequest = store.delete(sessionId);
      deleteRequest.onsuccess = () => {
        deleted = true;
      };

      const index = samplesStore.index('bySession');
      const keyRequest = index.getAllKeys(sessionId);
      keyRequest.onsuccess = () => {
        const keys = Array.isArray(keyRequest.result) ? keyRequest.result : [];
        for (const key of keys) {
          samplesStore.delete(key);
        }
      };
    };

    getRequest.onerror = () => {
      reject(
        new SessionStorageError(
          'read-failed',
          'Could not verify session sync status before deletion.',
          getRequest.error,
        ),
      );
    };

    tx.oncomplete = () => resolve(deleted);
    tx.onabort = () => {
      if (refusedError) {
        reject(refusedError);
        return;
      }
      reject(
        new SessionStorageError(
          'write-failed',
          'Session deletion transaction was aborted.',
          tx.error,
        ),
      );
    };
    tx.onerror = () => {
      if (refusedError) {
        reject(refusedError);
        return;
      }
      reject(
        new SessionStorageError(
          'write-failed',
          'Failed to delete synchronized session record.',
          tx.error,
        ),
      );
    };
  });
}

export async function getSessionStorageMeta(): Promise<SessionStorageMeta | null> {
  const db = await openSessionDatabase();

  return new Promise<SessionStorageMeta | null>((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readonly');
    const store = tx.objectStore(META_STORE);
    const request = store.get(SCHEMA_META_KEY);

    request.onsuccess = () => {
      resolve((request.result as SessionStorageMeta | undefined) ?? null);
    };
    request.onerror = () => {
      reject(
        new SessionStorageError(
          'read-failed',
          'Failed to read session storage schema metadata.',
          request.error,
        ),
      );
    };
  });
}

/**
 * Atomically persists genuine GPS samples using deterministic IDs so repeated
 * writes or recovery buffer drains never create duplicate points.
 */
export async function saveGpsSamples(
  samples: readonly GpsSample[],
): Promise<number> {
  if (samples.length === 0) return 0;

  const db = await openSessionDatabase();

  return new Promise<number>((resolve, reject) => {
    const tx = db.transaction(GPS_SAMPLES_STORE, 'readwrite');
    const store = tx.objectStore(GPS_SAMPLES_STORE);

    for (const sample of samples) {
      store.put(sample);
    }

    tx.oncomplete = () => resolve(samples.length);
    tx.onerror = () => {
      reject(
        new SessionStorageError(
          'write-failed',
          'Failed to persist recorded GPS samples locally.',
          tx.error,
        ),
      );
    };
    tx.onabort = () => {
      reject(
        new SessionStorageError(
          'write-failed',
          'Storage transaction aborted while saving GPS samples.',
          tx.error,
        ),
      );
    };
  });
}

export async function loadGpsSamplesForSession(
  sessionId: string,
): Promise<GpsSample[]> {
  const db = await openSessionDatabase();

  return new Promise<GpsSample[]>((resolve, reject) => {
    const tx = db.transaction(GPS_SAMPLES_STORE, 'readonly');
    const store = tx.objectStore(GPS_SAMPLES_STORE);
    const index = store.index('bySession');
    const request = index.getAll(sessionId);

    request.onsuccess = () => {
      const rawItems = Array.isArray(request.result) ? request.result : [];
      const records: GpsSample[] = [];
      for (const item of rawItems) {
        const normalized = normalizeStoredGpsSample(item);
        if (normalized) {
          records.push(normalized);
        }
      }
      records.sort((a, b) => a.timestamp - b.timestamp);
      resolve(records);
    };

    request.onerror = () => {
      reject(
        new SessionStorageError(
          'read-failed',
          `Failed to read GPS samples for session "${sessionId}".`,
          request.error,
        ),
      );
    };
  });
}

export async function loadAllGpsSamples(): Promise<GpsSample[]> {
  const db = await openSessionDatabase();

  return new Promise<GpsSample[]>((resolve, reject) => {
    const tx = db.transaction(GPS_SAMPLES_STORE, 'readonly');
    const store = tx.objectStore(GPS_SAMPLES_STORE);
    const request = store.getAll();

    request.onsuccess = () => {
      const rawItems = Array.isArray(request.result) ? request.result : [];
      const records: GpsSample[] = [];
      for (const item of rawItems) {
        const normalized = normalizeStoredGpsSample(item);
        if (normalized) {
          records.push(normalized);
        }
      }
      records.sort((a, b) => a.timestamp - b.timestamp);
      resolve(records);
    };

    request.onerror = () => {
      reject(
        new SessionStorageError(
          'read-failed',
          'Failed to read recorded GPS routes from local storage.',
          request.error,
        ),
      );
    };
  });
}
