import { useState } from 'react';
import type { SessionDateGroupData } from '../../data/sessionVisualFixtures';
import { DragHandle } from '../ui';
import { SessionHistory } from './SessionHistory';
import { StartSessionButton } from './StartSessionButton';

export interface SessionBottomSheetProps {
  groups: readonly SessionDateGroupData[];
  onSelectSession: (sessionId: string) => void;
}

export function SessionBottomSheet({
  groups,
  onSelectSession,
}: SessionBottomSheetProps) {
  const [prototypeNoticeVisible, setPrototypeNoticeVisible] = useState(false);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Fixed drag-handle region */}
      <div className="shrink-0 pt-2.5 pb-2">
        <DragHandle />
      </div>

      {/* Independently scrollable content area */}
      <div className="clipmax-scroll min-h-0 flex-1 overflow-y-auto px-3.5 pb-4 pt-1 min-[412px]:px-4">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col items-center gap-2">
            <StartSessionButton
              onPress={() => setPrototypeNoticeVisible((prev) => !prev)}
            />
            {prototypeNoticeVisible ? (
              <p
                role="status"
                className="text-center text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)]"
              >
                UI prototype preview — live GPS recording is not active in this stage.
              </p>
            ) : null}
          </div>

          <SessionHistory groups={groups} onSelectSession={onSelectSession} />
        </div>
      </div>
    </div>
  );
}
