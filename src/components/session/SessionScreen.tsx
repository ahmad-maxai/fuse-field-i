import { useMemo } from 'react';
import {
  groupSessionsByDate,
  type SessionRecord,
} from '../../data/sessionVisualFixtures';
import { SessionBottomSheet } from './SessionBottomSheet';

export interface SessionScreenProps {
  sessions: readonly SessionRecord[];
  onSelectSession: (sessionId: string) => void;
  onOpenNewSession: () => void;
}

export function SessionScreen({
  sessions,
  onSelectSession,
  onOpenNewSession,
}: SessionScreenProps) {
  const groups = useMemo(() => groupSessionsByDate(sessions), [sessions]);

  return (
    <SessionBottomSheet
      groups={groups}
      onSelectSession={onSelectSession}
      onOpenNewSession={onOpenNewSession}
    />
  );
}
