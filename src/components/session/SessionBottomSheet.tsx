import type { SessionDateGroupData } from '../../data/sessionVisualFixtures';
import { DragHandle, FloatingScrollViewport } from '../ui';
import { SessionHistory } from './SessionHistory';
import { StartSessionButton } from './StartSessionButton';

export interface SessionBottomSheetProps {
  groups: readonly SessionDateGroupData[];
  onSelectSession: (sessionId: string) => void;
  onOpenNewSession: () => void;
}

export function SessionBottomSheet({
  groups,
  onSelectSession,
  onOpenNewSession,
}: SessionBottomSheetProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Fixed drag-handle region */}
      <div className="shrink-0 pt-2.5 pb-2">
        <DragHandle />
      </div>

      {/* Independently scrollable content area with scroll-edge fades */}
      <FloatingScrollViewport
        fadeSurface="dock"
        className="min-h-0 flex-1"
        contentClassName="px-3.5 pb-5 pt-1 min-[412px]:px-4"
      >
        <div className="flex flex-col gap-4">
          <StartSessionButton onPress={onOpenNewSession} />

          <SessionHistory groups={groups} onSelectSession={onSelectSession} />
        </div>
      </FloatingScrollViewport>
    </div>
  );
}
