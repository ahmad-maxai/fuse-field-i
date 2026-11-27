import { useState } from 'react';
import type { MapStyleId, MapViewMode } from '../../data/mapVisualConfig';
import { MapControlSheet } from './MapControlSheet';

export function MapScreen() {
  const [selectedDateId, setSelectedDateId] = useState<string>('today');
  const [selectedStyle, setSelectedStyle] = useState<MapStyleId>('satellite');
  const [viewMode, setViewMode] = useState<MapViewMode>('2d');
  const [explodedSelected, setExplodedSelected] = useState<boolean>(false);

  return (
    <MapControlSheet
      selectedDateId={selectedDateId}
      onSelectDate={setSelectedDateId}
      selectedStyle={selectedStyle}
      onSelectStyle={setSelectedStyle}
      viewMode={viewMode}
      onChangeViewMode={setViewMode}
      explodedSelected={explodedSelected}
      onToggleExploded={() => setExplodedSelected((prev) => !prev)}
    />
  );
}
