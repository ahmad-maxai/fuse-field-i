import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  completeSessionRecord,
  createSessionRecord,
  getNextSessionIdentity,
  markInterruptedSessionsOnRestore,
  pauseSessionRecord,
  renameSessionRecord,
  resumeSessionRecord,
  startSessionRecord,
  touchSessionHeartbeat,
  type NextSessionIdentity,
  type SessionRecord,
} from '../services/sessionLifecycle';
import {
  loadAllSessions,
  saveSession,
  saveSessions,
} from '../services/sessionStorage';

export interface CreateLocalSessionInput {
  title: string;
  initialStatus: 'draft' | 'active';
  endTimeLabel?: string;
  targetLabel?: string;
}

export interface UseSessionsResult {
  sessions: readonly SessionRecord[];
  isLoaded: boolean;
  storageError: string | null;
  nowMs: number;
  activeCount: number;
  pausedCount: number;
  draftCount: number;
  interruptedCount: number;
  nextSessionIdentity: NextSessionIdentity;
  dismissStorageError: () => void;
  retryLoad: () => Promise<void>;
  createSession: (input: CreateLocalSessionInput) => Promise<SessionRecord | null>;
  startSession: (sessionId: string) => Promise<boolean>;
  pauseSession: (sessionId: string) => Promise<boolean>;
  resumeSession: (sessionId: string) => Promise<boolean>;
  completeSession: (sessionId: string) => Promise<boolean>;
  renameSession: (sessionId: string, nextTitle: string) => Promise<boolean>;
  updateSessionRecordingMeta: (
    sessionId: string,
    patch: {
      gpsSampleCount: number;
      lastRecordedAt: number | null;
      recordedDistanceMeters: number;
    },
  ) => void;
  updateSessionNetworkMeta: (
    sessionId: string,
    networkSampleCount: number,
  ) => void;
}

const HEARTBEAT_INTERVAL_MS = 15_000;
const CLOCK_TICK_INTERVAL_MS = 1_000;

export function useSessions(): UseSessionsResult {
  const [sessions, setSessions] = useState<readonly SessionRecord[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const sessionsRef = useRef<readonly SessionRecord[]>([]);
  const hasRestoredRef = useRef(false);

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  const hydrateFromStorage = useCallback(async (detectInterrupted: boolean) => {
    try {
      const loaded = await loadAllSessions();
      if (detectInterrupted) {
        const { sessions: recovered, changed } =
          markInterruptedSessionsOnRestore(loaded);
        if (changed.length > 0) {
          await saveSessions(changed);
        }
        sessionsRef.current = recovered;
        setSessions(recovered);
      } else {
        sessionsRef.current = loaded;
        setSessions(loaded);
      }
      setStorageError(null);
      setIsLoaded(true);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to load saved sessions from local storage.';
      setStorageError(message);
      setIsLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (hasRestoredRef.current) return;
    hasRestoredRef.current = true;
    void hydrateFromStorage(true);
  }, [hydrateFromStorage]);

  const retryLoad = useCallback(async () => {
    await hydrateFromStorage(false);
  }, [hydrateFromStorage]);

  const dismissStorageError = useCallback(() => {
    setStorageError(null);
  }, []);

  const counts = useMemo(() => {
    let active = 0;
    let paused = 0;
    let draft = 0;
    let interrupted = 0;

    for (const session of sessions) {
      if (session.status === 'active') {
        active += 1;
        if (session.interrupted) {
          interrupted += 1;
        }
      } else if (session.status === 'paused') {
        paused += 1;
      } else if (session.status === 'draft') {
        draft += 1;
      }
    }

    return { active, paused, draft, interrupted };
  }, [sessions]);

  const hasLiveActiveSession = counts.active > 0;

  // Live UI clock tick driven by real wall-clock timestamps (never blind counter increments).
  useEffect(() => {
    if (!hasLiveActiveSession) return;
    setNowMs(Date.now());
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, CLOCK_TICK_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [hasLiveActiveSession]);

  const hasUninterruptedActive = useMemo(
    () =>
      sessions.some(
        (session) => session.status === 'active' && !session.interrupted,
      ),
    [sessions],
  );

  // Periodic heartbeat persists `lastActiveAt` for clean unexpected-termination recovery.
  useEffect(() => {
    if (!hasUninterruptedActive) return;

    const intervalId = window.setInterval(() => {
      const now = Date.now();
      const updated = sessionsRef.current
        .filter((item) => item.status === 'active' && !item.interrupted)
        .map((item) => touchSessionHeartbeat(item, now));

      if (updated.length === 0) return;

      const updatedById = new Map(updated.map((item) => [item.id, item]));
      setSessions((prev) =>
        prev.map((item) => updatedById.get(item.id) ?? item),
      );
      void saveSessions(updated).catch((error) => {
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to update session heartbeat in local storage.';
        setStorageError(message);
      });
    }, HEARTBEAT_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [hasUninterruptedActive]);

  const persistTransition = useCallback(
    async (
      sessionId: string,
      transition: (current: SessionRecord, now: number) => SessionRecord,
    ): Promise<boolean> => {
      const current = sessionsRef.current.find((item) => item.id === sessionId);
      if (!current) return false;

      let nextRecord: SessionRecord;
      try {
        nextRecord = transition(current, Date.now());
      } catch (error) {
        setStorageError(
          error instanceof Error
            ? error.message
            : 'Session state transition is not allowed.',
        );
        return false;
      }

      if (nextRecord === current) {
        return true;
      }

      try {
        await saveSession(nextRecord);
        const nextList = sessionsRef.current.map((item) =>
          item.id === sessionId ? nextRecord : item,
        );
        sessionsRef.current = nextList;
        setSessions(nextList);
        setNowMs(Date.now());
        setStorageError(null);
        return true;
      } catch (error) {
        setStorageError(
          error instanceof Error
            ? error.message
            : 'Failed to save session change locally.',
        );
        return false;
      }
    },
    [],
  );

  const createSession = useCallback(
    async (input: CreateLocalSessionInput): Promise<SessionRecord | null> => {
      const now = Date.now();
      const identity = getNextSessionIdentity(sessionsRef.current);
      const record = createSessionRecord({
        identity,
        title: input.title,
        initialStatus: input.initialStatus,
        endTimeLabel: input.endTimeLabel,
        targetLabel: input.targetLabel,
        now,
      });

      try {
        await saveSession(record);
        const nextList = [record, ...sessionsRef.current];
        sessionsRef.current = nextList;
        setSessions(nextList);
        setNowMs(now);
        setStorageError(null);
        return record;
      } catch (error) {
        setStorageError(
          error instanceof Error
            ? error.message
            : 'Failed to save the new session locally.',
        );
        return null;
      }
    },
    [],
  );

  const startSession = useCallback(
    (sessionId: string) =>
      persistTransition(sessionId, (current, now) =>
        startSessionRecord(current, now),
      ),
    [persistTransition],
  );

  const pauseSession = useCallback(
    (sessionId: string) =>
      persistTransition(sessionId, (current, now) =>
        pauseSessionRecord(current, now),
      ),
    [persistTransition],
  );

  const resumeSession = useCallback(
    (sessionId: string) =>
      persistTransition(sessionId, (current, now) =>
        resumeSessionRecord(current, now),
      ),
    [persistTransition],
  );

  const completeSession = useCallback(
    (sessionId: string) =>
      persistTransition(sessionId, (current, now) =>
        completeSessionRecord(current, now),
      ),
    [persistTransition],
  );

  const renameSession = useCallback(
    (sessionId: string, nextTitle: string) =>
      persistTransition(sessionId, (current, now) =>
        renameSessionRecord(current, nextTitle, now),
      ),
    [persistTransition],
  );

  const updateSessionRecordingMeta = useCallback(
    (
      sessionId: string,
      patch: {
        gpsSampleCount: number;
        lastRecordedAt: number | null;
        recordedDistanceMeters: number;
      },
    ) => {
      const current = sessionsRef.current.find((item) => item.id === sessionId);
      if (!current) return;
      if (
        current.linkedData.gpsSampleCount === patch.gpsSampleCount &&
        current.lastRecordedAt === patch.lastRecordedAt &&
        Math.abs(current.recordedDistanceMeters - patch.recordedDistanceMeters) < 0.01
      ) {
        return;
      }

      const updated: SessionRecord = {
        ...current,
        lastRecordedAt: patch.lastRecordedAt,
        recordedDistanceMeters: patch.recordedDistanceMeters,
        updatedAt: Date.now(),
        linkedData: {
          ...current.linkedData,
          gpsSampleCount: patch.gpsSampleCount,
          latestFixAt: patch.lastRecordedAt,
        },
      };

      const nextList = sessionsRef.current.map((item) =>
        item.id === sessionId ? updated : item,
      );
      sessionsRef.current = nextList;
      setSessions(nextList);
      void saveSession(updated).catch(() => {
        // Sample rows remain durably persisted in gpsSamples store
      });
    },
    [],
  );

  const updateSessionNetworkMeta = useCallback(
    (sessionId: string, networkSampleCount: number) => {
      const current = sessionsRef.current.find((item) => item.id === sessionId);
      if (!current) return;
      if (current.linkedData.networkSampleCount === networkSampleCount) {
        return;
      }

      const updated: SessionRecord = {
        ...current,
        updatedAt: Date.now(),
        linkedData: {
          ...current.linkedData,
          networkSampleCount,
        },
      };

      const nextList = sessionsRef.current.map((item) =>
        item.id === sessionId ? updated : item,
      );
      sessionsRef.current = nextList;
      setSessions(nextList);
      void saveSession(updated).catch(() => {
        // Rows remain durably persisted in networkMeasurements store
      });
    },
    [],
  );

  const nextSessionIdentity = useMemo(
    () => getNextSessionIdentity(sessions),
    [sessions],
  );

  return {
    sessions,
    isLoaded,
    storageError,
    nowMs,
    activeCount: counts.active,
    pausedCount: counts.paused,
    draftCount: counts.draft,
    interruptedCount: counts.interrupted,
    nextSessionIdentity,
    dismissStorageError,
    retryLoad,
    createSession,
    startSession,
    pauseSession,
    resumeSession,
    completeSession,
    renameSession,
    updateSessionRecordingMeta,
    updateSessionNetworkMeta,
  };
}
