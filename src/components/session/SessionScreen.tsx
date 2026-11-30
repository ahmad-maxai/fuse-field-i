import { useMemo } from 'react';
import {
  groupSessionsByDate,
  type SessionRecord,
} from '../../data/sessionVisualFixtures';
import { SessionBottomSheet } from './SessionBottomSheet';

export interface SessionScreenProps {
  sessions: readonly SessionRecord[];
  onSelectSession: (sessionId: string) => void;
}

export function SessionScreen({
  sessions,
  onSelectSession,
}: SessionScreenProps) {
  const groups = useMemo(() => groupSessionsByDate(sessions), [sessions]);

  return (
    <SessionBottomSheet groups={groups} onSelectSession={onSelectSession} />
  );
}
