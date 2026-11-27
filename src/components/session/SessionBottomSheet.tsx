import type { SessionDateGroupData } from '../../data/sessionVisualFixtures';
import { Divider, DragHandle } from '../ui';
import { SessionHistory } from './SessionHistory';
import { StartSessionButton } from './StartSessionButton';

export interface SessionBottomSheetProps {
  groups: readonly SessionDateGroupData[];
}

export function SessionBottomSheet({ groups }: SessionBottomSheetProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Fixed drag-handle region */}
      <div className="shrink-0 pt-2.5 pb-2">
        <DragHandle />
      </div>

      {/* Independently scrollable content area */}
      <div className="clipmax-scroll min-h-0 flex-1 overflow-y-auto px-3.5 pb-4 pt-1 min-[412px]:px-4">
        <div className="flex flex-col gap-4">
          <StartSessionButton />
          <Divider />
          <SessionHistory groups={groups} />
        </div>
      </div>
    </div>
  );
}
