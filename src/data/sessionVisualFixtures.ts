export type SessionStatusLabel = 'Coordination' | 'Pending';

export interface SessionVisualEntry {
  id: string;
  title: string;
  status: SessionStatusLabel;
  metaText: string;
  sequenceTag?: string;
  footerTag?: string;
  showSync: boolean;
}

export interface SessionDateGroupData {
  id: string;
  label: string;
  entries: readonly SessionVisualEntry[];
}

/**
 * Static visual-only fixture data matching the approved Phase 3 Session reference.
 * Does not represent live telemetry or recorded field sessions.
 */
export const SESSION_HISTORY_GROUPS: readonly SessionDateGroupData[] = [
  {
    id: 'today',
    label: 'Today',
    entries: [
      {
        id: 'session-001',
        title: 'Session 001',
        status: 'Coordination',
        metaText: '09:15 • 1h 24m',
        sequenceTag: '#1',
        footerTag: 'Shre',
        showSync: false,
      },
    ],
  },
  {
    id: 'yesterday',
    label: 'Yesterday',
    entries: [
      {
        id: 'session-002',
        title: 'Session 002',
        status: 'Pending',
        metaText: '2:20 pm • 1h 5m',
        showSync: true,
      },
    ],
  },
  {
    id: 'nov-22',
    label: 'Nov 22',
    entries: [],
  },
] as const;
