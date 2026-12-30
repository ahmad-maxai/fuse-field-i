import { useMemo } from 'react';
import {
  groupSessionsByDate,
  type SessionRecord,
} from '../../services/sessionLifecycle';
import { SessionBottomSheet } from './SessionBottomSheet';

export interface SessionScreenProps {
  sessions: readonly SessionRecord[];
  isLoaded: boolean;
  storageError: string | null;
  nowMs: number;
  activeCount: number;
  pausedCount: number;
  draftCount: number;
  interruptedCount: number;
  onSelectSession: (sessionId: string) => void;
  onOpenNewSession: () => void;
  onRetryLoad?: () => void;
  onDismissStorageError?: () => void;
}

export function SessionScreen({
  sessions,
  isLoaded,
  storageError,
  nowMs,
  activeCount,
  pausedCount,
  draftCount,
  interruptedCount,
  onSelectSession,
  onOpenNewSession,
  onRetryLoad,
  onDismissStorageError,
}: SessionScreenProps) {
  const groups = useMemo(
    () => groupSessionsByDate(sessions, nowMs),
    [sessions, nowMs],
  );

  return (
    <SessionBottomSheet
      groups={groups}
      totalCount={sessions.length}
      activeCount={activeCount}
      pausedCount={pausedCount}
      draftCount={draftCount}
      interruptedCount={interruptedCount}
      isLoaded={isLoaded}
      storageError={storageError}
      nowMs={nowMs}
      onSelectSession={onSelectSession}
      onOpenNewSession={onOpenNewSession}
      onRetryLoad={onRetryLoad}
      onDismissStorageError={onDismissStorageError}
    />
  );
}
