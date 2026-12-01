export type SessionSyncState =
  | 'not-synced'
  | 'syncing'
  | 'synced'
  | 'sync-failed';

export interface SessionRecord {
  id: string;
  dateGroupId: 'today' | 'yesterday' | 'nov-27' | 'nov-20';
  code: string;
  defaultTitle: string;
  title: string;
  dateTimeLabel: string;
  durationLabel: string;
  syncStatus: SessionSyncState;
  inProgress?: boolean;
  endTimeLabel?: string;
  targetLabel?: string;
}

export interface NextSessionIdentity {
  sequenceNumber: number;
  id: string;
  code: string;
  defaultTitle: string;
}

export interface SessionDateGroupMeta {
  id: SessionRecord['dateGroupId'];
  label: string;
}

export interface SessionDateGroupData {
  id: SessionRecord['dateGroupId'];
  label: string;
  entries: readonly SessionRecord[];
}

export const SESSION_DATE_GROUP_ORDER: readonly SessionDateGroupMeta[] = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'nov-27', label: '27 Nov' },
  { id: 'nov-20', label: '20 Nov' },
] as const;

/**
 * UI-first prototype session records aligned with the Session History sketch
 * and Session Detail Card specification. Does not represent live recorded telemetry.
 */
export const INITIAL_SESSION_RECORDS: readonly SessionRecord[] = [
  {
    id: 'session-16',
    dateGroupId: 'today',
    code: '#16',
    defaultTitle: 'Session #16',
    title: 'Session #16',
    dateTimeLabel: '30 NOV • 11:10 AM',
    durationLabel: '0hr 42m',
    syncStatus: 'not-synced',
    inProgress: true,
  },
  {
    id: 'session-15',
    dateGroupId: 'yesterday',
    code: '#15',
    defaultTitle: 'Session #15',
    title: 'Session #15',
    dateTimeLabel: '28 NOV • 09:30 AM',
    durationLabel: '3hr 13m',
    syncStatus: 'not-synced',
  },
  {
    id: 'session-14',
    dateGroupId: 'yesterday',
    code: '#14',
    defaultTitle: 'Session #14',
    title: 'Session #14',
    dateTimeLabel: '28 NOV • 02:15 PM',
    durationLabel: '1hr 48m',
    syncStatus: 'synced',
  },
  {
    id: 'session-13',
    dateGroupId: 'yesterday',
    code: '#13',
    defaultTitle: 'Session #13',
    title: 'Session #13',
    dateTimeLabel: '28 NOV • 07:45 AM',
    durationLabel: '2hr 05m',
    syncStatus: 'sync-failed',
  },
  {
    id: 'session-12',
    dateGroupId: 'nov-27',
    code: '#12',
    defaultTitle: 'Session #12',
    title: 'Session #12',
    dateTimeLabel: '27 NOV • 04:20 PM',
    durationLabel: '1hr 12m',
    syncStatus: 'synced',
  },
] as const;

export function groupSessionsByDate(
  sessions: readonly SessionRecord[],
): readonly SessionDateGroupData[] {
  return SESSION_DATE_GROUP_ORDER.map((group) => ({
    id: group.id,
    label: group.label,
    entries: sessions.filter((session) => session.dateGroupId === group.id),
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

const MONTH_ABBR = [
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

export function formatNewSessionDateTimeLabel(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = MONTH_ABBR[date.getMonth()] ?? 'DEC';
  const rawHours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const meridiem = rawHours >= 12 ? 'PM' : 'AM';
  const displayHour = String(rawHours % 12 || 12).padStart(2, '0');
  return `${day} ${month} • ${displayHour}:${minutes} ${meridiem}`;
}
