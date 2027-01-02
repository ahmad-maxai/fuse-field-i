import type { MapStyleId, MapViewMode } from '../../data/mapVisualConfig';
import { DragHandle } from '../ui';
import { DateSelector } from './DateSelector';
import { MapStyleSelector } from './MapStyleSelector';
import { ViewModeSelector } from './ViewModeSelector';

export interface MapControlSheetProps {
  selectedDateId: string;
  onSelectDate: (id: string) => void;
  selectedStyle: MapStyleId;
  onSelectStyle: (style: MapStyleId) => void;
  viewMode: MapViewMode;
  onChangeViewMode: (mode: MapViewMode) => void;
}

export function MapControlSheet({
  selectedDateId,
  onSelectDate,
  selectedStyle,
  onSelectStyle,
  viewMode,
  onChangeViewMode,
}: MapControlSheetProps) {
  return (
    <div className="flex flex-col px-3.5 pt-2.5 pb-2 min-[412px]:px-4">
      <DragHandle className="mb-2.5" />

      <div className="flex items-end justify-between gap-2.5 min-[412px]:gap-3">
        <DateSelector
          selectedDateId={selectedDateId}
          onSelectDate={onSelectDate}
        />

        <MapStyleSelector
          selectedStyle={selectedStyle}
          onSelectStyle={onSelectStyle}
        />

        <ViewModeSelector
          viewMode={viewMode}
          onChangeViewMode={onChangeViewMode}
        />
      </div>
    </div>
  );
}
