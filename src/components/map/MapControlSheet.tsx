import type { MapStyleId, MapViewMode } from '../../data/mapVisualConfig';
import { DragHandle } from '../ui';
import { DateSelector } from './DateSelector';
import { ExplodedControl } from './ExplodedControl';
import { MapStyleSelector } from './MapStyleSelector';
import { ViewModeSelector } from './ViewModeSelector';

export interface MapControlSheetProps {
  selectedDateId: string;
  onSelectDate: (id: string) => void;
  selectedStyle: MapStyleId;
  onSelectStyle: (style: MapStyleId) => void;
  viewMode: MapViewMode;
  onChangeViewMode: (mode: MapViewMode) => void;
  explodedSelected: boolean;
  onToggleExploded: () => void;
}

export function MapControlSheet({
  selectedDateId,
  onSelectDate,
  selectedStyle,
  onSelectStyle,
  viewMode,
  onChangeViewMode,
  explodedSelected,
  onToggleExploded,
}: MapControlSheetProps) {
  return (
    <div className="flex flex-col px-2.5 pt-2.5 pb-1.5 min-[412px]:px-3">
      <DragHandle className="mb-2.5" />

      <div className="flex flex-wrap items-end justify-between gap-x-1.5 gap-y-2 min-[390px]:flex-nowrap">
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

        <ExplodedControl
          selected={explodedSelected}
          onToggle={onToggleExploded}
        />
      </div>
    </div>
  );
}
