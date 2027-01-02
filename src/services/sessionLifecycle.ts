export const SESSION_SCHEMA_VERSION = 5;

export type SessionStatus = 'draft' | 'active' | 'paused' | 'completed';

export type SessionSyncState =
  | 'not-synced'
  | 'syncing'
  | 'synced'
  | 'sync-failed';

export interface SessionLinkedDataSummary {
  gpsSampleCount: number;
  routeIds: string[];
  observationIds: string[];
  networkSampleCount: number;
  latestFixAt: number | null;
}

export interface SessionRecord {
  id: string;
  schemaVersion: number;
  code: string;
  defaultTitle: string;
  title: string;
  status: SessionStatus;
  syncStatus: SessionSyncState;
  createdAt: number;
  updatedAt: number;
  startedAt: number | null;
  activeRunStartedAt: number | null;
  lastPausedAt: number | null;
  completedAt: number | null;
  lastActiveAt: number | null;
  accumulatedActiveMs: number;
  interrupted: boolean;
  /** Increments on each resume / recovery so route rendering breaks lines across pauses and interruptions */
  recordingSegmentIndex: number;
  lastRecordedAt: number | null;
  recordedDistanceMeters: number;
  endTimeLabel?: string;
  targetLabel?: string;
  linkedData: SessionLinkedDataSummary;
}

export interface NextSessionIdentity {
  sequenceNumber: number;
  id: string;
  code: string;
  defaultTitle: string;
}

export interface SessionDateGroupData {
  id: string;
  label: string;
  entries: readonly SessionRecord[];
}

export interface CreateSessionOptions {
  identity: NextSessionIdentity;
  title?: string;
  initialStatus?: 'draft' | 'active';
  endTimeLabel?: string;
  targetLabel?: string;
  now?: number;
}

export class InvalidSessionTransitionError extends Error {
  readonly fromStatus: SessionStatus;
  readonly action: string;

  constructor(fromStatus: SessionStatus, action: string) {
    super(`Cannot ${action} a session while status is "${fromStatus}".`);
    this.name = 'InvalidSessionTransitionError';
    this.fromStatus = fromStatus;
    this.action = action;
  }
}

export function createEmptyLinkedData(): SessionLinkedDataSummary {
  return {
    gpsSampleCount: 0,
    routeIds: [],
    observationIds: [],
    networkSampleCount: 0,
    latestFixAt: null,
  };
}

export function createSessionRecord(
  options: CreateSessionOptions,
): SessionRecord {
  const now = options.now ?? Date.now();
  const initialStatus = options.initialStatus ?? 'active';
  const trimmedTitle = options.title?.trim();
  const title = trimmedTitle || options.identity.defaultTitle;
  const isStartingNow = initialStatus === 'active';

  return {
    id: options.identity.id,
    schemaVersion: SESSION_SCHEMA_VERSION,
    code: options.identity.code,
    defaultTitle: options.identity.defaultTitle,
    title,
    status: initialStatus,
    syncStatus: 'not-synced',
    createdAt: now,
    updatedAt: now,
    startedAt: isStartingNow ? now : null,
    activeRunStartedAt: isStartingNow ? now : null,
    lastPausedAt: null,
    completedAt: null,
    lastActiveAt: isStartingNow ? now : null,
    accumulatedActiveMs: 0,
    interrupted: false,
    recordingSegmentIndex: 0,
    lastRecordedAt: null,
    recordedDistanceMeters: 0,
    endTimeLabel: options.endTimeLabel || undefined,
    targetLabel: options.targetLabel || undefined,
    linkedData: createEmptyLinkedData(),
  };
}

export function startSessionRecord(
  session: SessionRecord,
  now: number = Date.now(),
): SessionRecord {
  if (session.status !== 'draft') {
    throw new InvalidSessionTransitionError(session.status, 'start');
  }

  return {
    ...session,
    status: 'active',
    startedAt: session.startedAt ?? now,
    activeRunStartedAt: now,
    lastActiveAt: now,
    updatedAt: now,
    interrupted: false,
  };
}

export function pauseSessionRecord(
  session: SessionRecord,
  now: number = Date.now(),
): SessionRecord {
  if (session.status !== 'active') {
    throw new InvalidSessionTransitionError(session.status, 'pause');
  }

  const runDelta =
    session.activeRunStartedAt !== null
      ? Math.max(0, now - session.activeRunStartedAt)
      : 0;

  return {
    ...session,
    status: 'paused',
    accumulatedActiveMs: session.accumulatedActiveMs + runDelta,
    activeRunStartedAt: null,
    lastPausedAt: now,
    lastActiveAt: now,
    updatedAt: now,
    interrupted: false,
  };
}

export function resumeSessionRecord(
  session: SessionRecord,
  now: number = Date.now(),
): SessionRecord {
  if (session.status === 'paused') {
    return {
      ...session,
      status: 'active',
      startedAt: session.startedAt ?? now,
      activeRunStartedAt: now,
      lastActiveAt: now,
      updatedAt: now,
      interrupted: false,
      recordingSegmentIndex: session.recordingSegmentIndex + 1,
    };
  }

  if (session.status === 'active' && session.interrupted) {
    return {
      ...session,
      activeRunStartedAt: session.activeRunStartedAt ?? now,
      lastActiveAt: now,
      updatedAt: now,
      interrupted: false,
      recordingSegmentIndex: session.recordingSegmentIndex + 1,
    };
  }

  throw new InvalidSessionTransitionError(session.status, 'resume');
}

export function completeSessionRecord(
  session: SessionRecord,
  now: number = Date.now(),
): SessionRecord {
  if (session.status === 'completed') {
    throw new InvalidSessionTransitionError(session.status, 'complete');
  }

  const runDelta =
    session.status === 'active' && session.activeRunStartedAt !== null
      ? Math.max(0, now - session.activeRunStartedAt)
      : 0;

  return {
    ...session,
    status: 'completed',
    accumulatedActiveMs: session.accumulatedActiveMs + runDelta,
    activeRunStartedAt: null,
    completedAt: now,
    lastActiveAt: session.status === 'active' ? now : session.lastActiveAt,
    updatedAt: now,
    interrupted: false,
  };
}

export function renameSessionRecord(
  session: SessionRecord,
  nextTitle: string,
  now: number = Date.now(),
): SessionRecord {
  const trimmed = nextTitle.trim();
  if (!trimmed) {
    throw new Error('Session title cannot be empty.');
  }
  if (trimmed === session.title) {
    return session;
  }

  return {
    ...session,
    title: trimmed.slice(0, 80),
    updatedAt: now,
  };
}

export function touchSessionHeartbeat(
  session: SessionRecord,
  now: number = Date.now(),
): SessionRecord {
  if (session.status !== 'active' || session.interrupted) {
    return session;
  }
  return {
    ...session,
    lastActiveAt: now,
  };
}

/**
 * Flags sessions that remained `active` when the app closed or restarted so
 * they are never silently discarded, auto-completed, or treated as lost.
 */
export function markInterruptedSessionsOnRestore(
  sessions: readonly SessionRecord[],
): {
  sessions: SessionRecord[];
  changed: SessionRecord[];
} {
  const changed: SessionRecord[] = [];
  const nextSessions = sessions.map((session) => {
    if (session.status === 'active' && !session.interrupted) {
      const flagged: SessionRecord = {
        ...session,
        interrupted: true,
      };
      changed.push(flagged);
      return flagged;
    }
    return session;
  });

  return { sessions: nextSessions, changed };
}

export function computeSessionDurationMs(
  session: SessionRecord,
  now: number = Date.now(),
): number {
  const base = Number.isFinite(session.accumulatedActiveMs)
    ? Math.max(0, session.accumulatedActiveMs)
    : 0;

  if (session.status === 'active' && session.activeRunStartedAt !== null) {
    return base + Math.max(0, now - session.activeRunStartedAt);
  }

  return base;
}

export function canDeleteSession(session: SessionRecord): boolean {
  return session.syncStatus === 'synced';
}

export function formatSessionDuration(
  durationMs: number,
  options?: { includeSeconds?: boolean },
): string {
  const safeMs = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (options?.includeSeconds) {
    if (hours > 0) {
      return `${hours}hr ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
    }
    if (minutes > 0) {
      return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
    }
    return `${seconds}s`;
  }

  if (hours === 0 && minutes === 0 && seconds > 0) {
    return `0m ${String(seconds).padStart(2, '0')}s`;
  }

  return `${hours}hr ${String(minutes).padStart(2, '0')}m`;
}

export function formatSessionDurationCompact(durationMs: number): string {
  const safeMs = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${seconds}s`;
}

const MONTH_ABBR_UPPER = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;

const MONTH_ABBR_TITLE = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatSessionDateTimeLabel(timestamp: number): string {
  const date = new Date(timestamp);
  const day = String(date.getDate()).padStart(2, '0');
  const month = MONTH_ABBR_UPPER[date.getMonth()] ?? 'JAN';
  const rawHours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const meridiem = rawHours >= 12 ? 'PM' : 'AM';
  const displayHour = String(rawHours % 12 || 12).padStart(2, '0');
  return `${day} ${month} • ${displayHour}:${minutes} ${meridiem}`;
}

export function formatSessionTimeOnly(timestamp: number): string {
  const date = new Date(timestamp);
  const rawHours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const meridiem = rawHours >= 12 ? 'PM' : 'AM';
  const displayHour = String(rawHours % 12 || 12).padStart(2, '0');
  return `${displayHour}:${minutes} ${meridiem}`;
}

export function getSessionStatusLabel(
  status: SessionStatus,
  interrupted?: boolean,
): string {
  if (status === 'active' && interrupted) {
    return 'Interrupted';
  }
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'active':
      return 'Active';
    case 'paused':
      return 'Paused';
    case 'completed':
      return 'Completed';
  }
}

export function getLocalDayStart(timestamp: number): number {
  const d = new Date(timestamp);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function getSessionDateGroupMeta(
  timestamp: number,
  now: number = Date.now(),
): { id: string; label: string; sortKey: number } {
  const dayStart = getLocalDayStart(timestamp);
  const todayStart = getLocalDayStart(now);
  const oneDayMs = 24 * 60 * 60 * 1000;
  const diffDays = Math.round((todayStart - dayStart) / oneDayMs);

  const d = new Date(dayStart);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const id = `${yyyy}-${mm}-${dd}`;

  if (diffDays === 0) {
    return { id, label: 'Today', sortKey: dayStart };
  }
  if (diffDays === 1) {
    return { id, label: 'Yesterday', sortKey: dayStart };
  }

  const monthTitle = MONTH_ABBR_TITLE[d.getMonth()] ?? 'Jan';
  const nowYear = new Date(now).getFullYear();
  const label =
    yyyy === nowYear
      ? `${d.getDate()} ${monthTitle}`
      : `${d.getDate()} ${monthTitle} ${yyyy}`;

  return { id, label, sortKey: dayStart };
}

export function groupSessionsByDate(
  sessions: readonly SessionRecord[],
  now: number = Date.now(),
): readonly SessionDateGroupData[] {
  const map = new Map<
    string,
    { label: string; sortKey: number; entries: SessionRecord[] }
  >();

  for (const session of sessions) {
    const meta = getSessionDateGroupMeta(session.createdAt, now);
    const existing = map.get(meta.id);
    if (existing) {
      existing.entries.push(session);
    } else {
      map.set(meta.id, {
        label: meta.label,
        sortKey: meta.sortKey,
        entries: [session],
      });
    }
  }

  return Array.from(map.entries())
    .sort((a, b) => b[1].sortKey - a[1].sortKey)
    .map(([id, group]) => ({
      id,
      label: group.label,
      entries: group.entries.sort((a, b) => b.createdAt - a.createdAt),
    }));
}

export function getNextSessionIdentity(
  sessions: readonly SessionRecord[],
): NextSessionIdentity {
  let highestNumber = 0;
  const usedIds = new Set<string>();

  for (const session of sessions) {
    usedIds.add(session.id);

    const sources = [session.code, session.defaultTitle, session.title];
    for (const source of sources) {
      const hashMatch = source.match(/#(\d+)/);
      if (hashMatch) {
        const parsed = Number.parseInt(hashMatch[1], 10);
        if (Number.isFinite(parsed) && parsed > highestNumber) {
          highestNumber = parsed;
        }
      }
      const idMatch = session.id.match(/^session-(\d+)$/);
      if (idMatch) {
        const parsedId = Number.parseInt(idMatch[1], 10);
        if (Number.isFinite(parsedId) && parsedId > highestNumber) {
          highestNumber = parsedId;
        }
      }
    }
  }

  let nextNumber = highestNumber + 1;
  while (usedIds.has(`session-${nextNumber}`)) {
    nextNumber += 1;
  }

  return {
    sequenceNumber: nextNumber,
    id: `session-${nextNumber}`,
    code: `#${nextNumber}`,
    defaultTitle: `Session #${nextNumber}`,
  };
}

export function normalizeStoredSessionRecord(raw: unknown): SessionRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<SessionRecord>;
  if (typeof candidate.id !== 'string' || !candidate.id.trim()) {
    return null;
  }

  const now = Date.now();
  const status: SessionStatus =
    candidate.status === 'draft' ||
    candidate.status === 'active' ||
    candidate.status === 'paused' ||
    candidate.status === 'completed'
      ? candidate.status
      : 'draft';

  const syncStatus: SessionSyncState =
    candidate.syncStatus === 'not-synced' ||
    candidate.syncStatus === 'syncing' ||
    candidate.syncStatus === 'synced' ||
    candidate.syncStatus === 'sync-failed'
      ? candidate.syncStatus
      : 'not-synced';

  const createdAt =
    typeof candidate.createdAt === 'number' && Number.isFinite(candidate.createdAt)
      ? candidate.createdAt
      : now;

  const updatedAt =
    typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
      ? candidate.updatedAt
      : createdAt;

  const linked = candidate.linkedData;
  const linkedData: SessionLinkedDataSummary = {
    gpsSampleCount:
      typeof linked?.gpsSampleCount === 'number' && Number.isFinite(linked.gpsSampleCount)
        ? Math.max(0, linked.gpsSampleCount)
        : 0,
    routeIds: Array.isArray(linked?.routeIds)
      ? linked.routeIds.filter((item): item is string => typeof item === 'string')
      : [],
    observationIds: Array.isArray(linked?.observationIds)
      ? linked.observationIds.filter((item): item is string => typeof item === 'string')
      : [],
    networkSampleCount:
      typeof linked?.networkSampleCount === 'number' &&
      Number.isFinite(linked.networkSampleCount)
        ? Math.max(0, linked.networkSampleCount)
        : 0,
    latestFixAt:
      typeof linked?.latestFixAt === 'number' && Number.isFinite(linked.latestFixAt)
        ? linked.latestFixAt
        : null,
  };

  const defaultTitle =
    typeof candidate.defaultTitle === 'string' && candidate.defaultTitle.trim()
      ? candidate.defaultTitle.trim()
      : candidate.id;

  const title =
    typeof candidate.title === 'string' && candidate.title.trim()
      ? candidate.title.trim()
      : defaultTitle;

  const code =
    typeof candidate.code === 'string' && candidate.code.trim()
      ? candidate.code.trim()
      : defaultTitle;

  return {
    id: candidate.id,
    schemaVersion: SESSION_SCHEMA_VERSION,
    code,
    defaultTitle,
    title,
    status,
    syncStatus,
    createdAt,
    updatedAt,
    startedAt:
      typeof candidate.startedAt === 'number' && Number.isFinite(candidate.startedAt)
        ? candidate.startedAt
        : null,
    activeRunStartedAt:
      typeof candidate.activeRunStartedAt === 'number' &&
      Number.isFinite(candidate.activeRunStartedAt)
        ? candidate.activeRunStartedAt
        : null,
    lastPausedAt:
      typeof candidate.lastPausedAt === 'number' &&
      Number.isFinite(candidate.lastPausedAt)
        ? candidate.lastPausedAt
        : null,
    completedAt:
      typeof candidate.completedAt === 'number' &&
      Number.isFinite(candidate.completedAt)
        ? candidate.completedAt
        : null,
    lastActiveAt:
      typeof candidate.lastActiveAt === 'number' &&
      Number.isFinite(candidate.lastActiveAt)
        ? candidate.lastActiveAt
        : null,
    accumulatedActiveMs:
      typeof candidate.accumulatedActiveMs === 'number' &&
      Number.isFinite(candidate.accumulatedActiveMs)
        ? Math.max(0, candidate.accumulatedActiveMs)
        : 0,
    interrupted: Boolean(candidate.interrupted),
    recordingSegmentIndex:
      typeof candidate.recordingSegmentIndex === 'number' &&
      Number.isFinite(candidate.recordingSegmentIndex)
        ? Math.max(0, Math.trunc(candidate.recordingSegmentIndex))
        : 0,
    lastRecordedAt:
      typeof candidate.lastRecordedAt === 'number' &&
      Number.isFinite(candidate.lastRecordedAt)
        ? candidate.lastRecordedAt
        : null,
    recordedDistanceMeters:
      typeof candidate.recordedDistanceMeters === 'number' &&
      Number.isFinite(candidate.recordedDistanceMeters)
        ? Math.max(0, candidate.recordedDistanceMeters)
        : 0,
    endTimeLabel:
      typeof candidate.endTimeLabel === 'string' && candidate.endTimeLabel.trim()
        ? candidate.endTimeLabel.trim()
        : undefined,
    targetLabel:
      typeof candidate.targetLabel === 'string' && candidate.targetLabel.trim()
        ? candidate.targetLabel.trim()
        : undefined,
    linkedData,
  };
}
