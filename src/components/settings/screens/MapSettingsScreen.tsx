import {
  APPROVED_EXPLODED_LAYER_DEFINITIONS,
  MAP_STYLE_OPTIONS,
  type ExplodedLayerId,
  type MapStyleId,
  type MapViewMode,
} from '../../../data/mapVisualConfig';
import { SegmentedControl } from '../../ui';
import {
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
  SettingsToggleRow,
} from '../shared';

export interface MapSettingsScreenProps {
  selectedStyle: MapStyleId;
  onSelectStyle: (style: MapStyleId) => void;
  viewMode: MapViewMode;
  onChangeViewMode: (mode: MapViewMode) => void;
  explodedOpen: boolean;
  onToggleExploded: (open: boolean) => void;
  layerVisibility: Record<ExplodedLayerId, boolean>;
  onToggleLayer: (layerId: ExplodedLayerId) => void;
  rememberLastView: boolean;
  onToggleRememberLastView: (enabled: boolean) => void;
  defaultViewMode: MapViewMode;
  onChangeDefaultViewMode: (mode: MapViewMode) => void;
}

const VIEW_MODE_OPTIONS: readonly { value: MapViewMode; label: string }[] = [
  { value: '2d', label: '2D' },
  { value: '3d', label: '3D' },
];

const STYLE_SEGMENT_OPTIONS: readonly { value: MapStyleId; label: string }[] =
  MAP_STYLE_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }));

export function MapSettingsScreen({
  selectedStyle,
  onSelectStyle,
  viewMode,
  onChangeViewMode,
  explodedOpen,
  onToggleExploded,
  layerVisibility,
  onToggleLayer,
  rememberLastView,
  onToggleRememberLastView,
  defaultViewMode,
  onChangeDefaultViewMode,
}: MapSettingsScreenProps) {
  return (
    <>
      <SettingsPrototypeNote>
        Controls stay synchronized with the live geographic map, style
        selection, 2D/3D camera tilt, and Exploded Mode spatial layers.
      </SettingsPrototypeNote>

      <SettingsSection title="Map Style & View Mode">
        <div className="flex flex-col gap-2.5 px-4 py-3.5">
          <div>
            <p className="text-[13.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[14px]">
              Map style selection
            </p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)] min-[375px]:text-[12px]">
              Switches live geographic style while preserving camera position
            </p>
          </div>
          <div className="overflow-x-auto">
            <SegmentedControl
              ariaLabel="Map style selection"
              options={STYLE_SEGMENT_OPTIONS}
              value={selectedStyle}
              onChange={onSelectStyle}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[14px]">
              2D view / 3D view
            </p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)] min-[375px]:text-[12px]">
              Active perspective:{' '}
              {viewMode === '2d' ? '2D planimetric view' : '3D pitched view'}
            </p>
          </div>
          <SegmentedControl
            ariaLabel="Map perspective view"
            options={VIEW_MODE_OPTIONS}
            value={viewMode}
            onChange={onChangeViewMode}
          />
        </div>

        <SettingsToggleRow
          label="Exploded Mode"
          description="Separate the 5 approved spatial layers vertically while keeping identical WGS84 coordinates, scale, and orientation"
          checked={explodedOpen}
          onChange={onToggleExploded}
        />
      </SettingsSection>

      <SettingsSection title="Spatial Layer Visibility (Exploded Mode)">
        <SettingsInfoRow
          label="Geographic alignment"
          description="All layers share the live MapLibre WGS84 (EPSG:4326) coordinate reference system and camera projection"
        />
        {APPROVED_EXPLODED_LAYER_DEFINITIONS.map((layer) => (
          <SettingsToggleRow
            key={layer.id}
            label={`${layer.order}. ${layer.label}`}
            description={
              layerVisibility[layer.id]
                ? `Visible · ${layer.emptyState}`
                : `Hidden · ${layer.emptyState}`
            }
            checked={layerVisibility[layer.id]}
            onChange={() => onToggleLayer(layer.id)}
          />
        ))}
      </SettingsSection>

      <SettingsSection title="Startup Map View">
        <SettingsToggleRow
          label="Remember last map view"
          description="Reopen using the most recent map style and view mode"
          checked={rememberLastView}
          onChange={onToggleRememberLastView}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[14px]">
              Default map view
            </p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)] min-[375px]:text-[12px]">
              Used when Remember last map view is turned off
            </p>
          </div>
          <SegmentedControl
            ariaLabel="Default map view mode"
            options={VIEW_MODE_OPTIONS}
            value={defaultViewMode}
            onChange={onChangeDefaultViewMode}
          />
        </div>
      </SettingsSection>
    </>
  );
}
