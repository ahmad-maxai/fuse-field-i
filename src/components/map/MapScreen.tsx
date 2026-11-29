import { MapControlSheet, type MapControlSheetProps } from './MapControlSheet';

export type MapScreenProps = MapControlSheetProps;

export function MapScreen(props: MapScreenProps) {
  return <MapControlSheet {...props} />;
}
