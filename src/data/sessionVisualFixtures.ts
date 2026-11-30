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
