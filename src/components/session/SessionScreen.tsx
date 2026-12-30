import { useMemo } from 'react';
import type { SessionRecordingStatus } from '../../services/gpsRecording';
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
  recordingCount: number;
  pausedCount: number;
  draftCount: number;
  interruptedCount: number;
  totalSampleCount: number;
  totalNetworkCount?: number;
  recordingStatusBySession: Readonly<Record<string, SessionRecordingStatus>>;
  sampleCountBySession: Readonly<Record<string, number>>;
  distanceBySession: Readonly<Record<string, number>>;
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
  recordingCount,
  pausedCount,
  draftCount,
  interruptedCount,
  totalSampleCount,
  totalNetworkCount = 0,
  recordingStatusBySession,
  sampleCountBySession,
  distanceBySession,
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
      recordingCount={recordingCount}
      pausedCount={pausedCount}
      draftCount={draftCount}
      interruptedCount={interruptedCount}
      totalSampleCount={totalSampleCount}
      totalNetworkCount={totalNetworkCount}
      isLoaded={isLoaded}
      storageError={storageError}
      nowMs={nowMs}
      recordingStatusBySession={recordingStatusBySession}
      sampleCountBySession={sampleCountBySession}
      distanceBySession={distanceBySession}
      onSelectSession={onSelectSession}
      onOpenNewSession={onOpenNewSession}
      onRetryLoad={onRetryLoad}
      onDismissStorageError={onDismissStorageError}
    />
  );
}
