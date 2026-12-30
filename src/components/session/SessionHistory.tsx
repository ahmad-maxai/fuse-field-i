import type { SessionRecordingStatus } from '../../services/gpsRecording';
import type { SessionDateGroupData } from '../../services/sessionLifecycle';
import { SessionDateGroup } from './SessionDateGroup';

export interface SessionHistoryProps {
  groups: readonly SessionDateGroupData[];
  nowMs: number;
  recordingStatusBySession: Readonly<Record<string, SessionRecordingStatus>>;
  sampleCountBySession: Readonly<Record<string, number>>;
  distanceBySession: Readonly<Record<string, number>>;
  onSelectSession: (sessionId: string) => void;
}

export function SessionHistory({
  groups,
  nowMs,
  recordingStatusBySession,
  sampleCountBySession,
  distanceBySession,
  onSelectSession,
}: SessionHistoryProps) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <SessionDateGroup
          key={group.id}
          group={group}
          nowMs={nowMs}
          recordingStatusBySession={recordingStatusBySession}
          sampleCountBySession={sampleCountBySession}
          distanceBySession={distanceBySession}
          onSelectSession={onSelectSession}
        />
      ))}
    </div>
  );
}
