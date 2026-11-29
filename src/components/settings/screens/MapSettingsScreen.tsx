import { useState } from 'react';
import { MAP_STYLE_OPTIONS, type MapStyleId, type MapViewMode } from '../../../data/mapVisualConfig';
import {
  APPROVED_EXPLODED_LAYERS,
  INITIAL_MAP_VISUALIZATION_PREFERENCES,
  type ExplodedLayerItem,
  type MapVisualizationPreferences,
} from '../../../data/settingsContent';
import { SegmentedControl } from '../../ui';
import {
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
  SettingsToggleRow,
} from '../shared';

const VIEW_MODE_OPTIONS: readonly { value: MapViewMode; label: string }[] = [
  { value: '2d', label: '2D' },
  { value: '3d', label: '3D' },
];

const STYLE_SEGMENT_OPTIONS: readonly { value: MapStyleId; label: string }[] =
  MAP_STYLE_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }));

export function MapSettingsScreen() {
  const [prefs, setPrefs] = useState<MapVisualizationPreferences>(
    INITIAL_MAP_VISUALIZATION_PREFERENCES,
  );

  function toggleLayer(layerId: ExplodedLayerItem['id']) {
    setPrefs((prev) => ({
      ...prev,
      visibleLayers: {
        ...prev.visibleLayers,
        [layerId]: !prev.visibleLayers[layerId],
      },
    }));
  }

  return (
    <>
      <SettingsPrototypeNote>
        UI preference controls for map presentation. Changes update local
        preview settings without altering the static satellite backdrop.
      </SettingsPrototypeNote>

      <SettingsSection title="Map Style & View Mode">
        <div className="flex flex-col gap-2.5 px-4 py-3.5">
          <div>
            <p className="text-[13.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[14px]">
              Map style selection
            </p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)] min-[375px]:text-[12px]">
              Choose base rendering style preference
            </p>
          </div>
          <div className="overflow-x-auto">
            <SegmentedControl
              ariaLabel="Map style selection"
              options={STYLE_SEGMENT_OPTIONS}
              value={prefs.mapStyle}
              onChange={(mapStyle) =>
                setPrefs((prev) => ({ ...prev, mapStyle }))
              }
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)] min-[375px]:text-[14px]">
              2D view / 3D view
            </p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)] min-[375px]:text-[12px]">
              Active perspective preference:{' '}
              {prefs.viewMode === '2d' ? '2D view' : '3D view'}
            </p>
          </div>
          <SegmentedControl
            ariaLabel="Map perspective view"
            options={VIEW_MODE_OPTIONS}
            value={prefs.viewMode}
            onChange={(viewMode) => setPrefs((prev) => ({ ...prev, viewMode }))}
          />
        </div>

        <SettingsToggleRow
          label="Exploded Mode"
          description="Separate approved spatial layers while keeping exact geographic coordinate alignment, scale, and orientation"
          checked={prefs.explodedMode}
          onChange={(explodedMode) =>
            setPrefs((prev) => ({ ...prev, explodedMode }))
          }
        />
      </SettingsSection>

      <SettingsSection title="Spatial Layer Visibility (Exploded Mode)">
        <SettingsInfoRow
          label="Geographic alignment"
          description="All layers share the same coordinate reference system, scale, orientation, and positioning"
        />
        {APPROVED_EXPLODED_LAYERS.map((layer) => (
          <SettingsToggleRow
            key={layer.id}
            label={`${layer.order}. ${layer.label}`}
            description={
              prefs.visibleLayers[layer.id]
                ? 'Visible in Exploded Mode'
                : 'Hidden in Exploded Mode'
            }
            checked={prefs.visibleLayers[layer.id]}
            onChange={() => toggleLayer(layer.id)}
          />
        ))}
      </SettingsSection>

      <SettingsSection title="Startup Map View">
        <SettingsToggleRow
          label="Remember last map view"
          description="Reopen using the most recent map style and view mode"
          checked={prefs.rememberLastView}
          onChange={(rememberLastView) =>
            setPrefs((prev) => ({ ...prev, rememberLastView }))
          }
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
            value={prefs.defaultViewMode}
            onChange={(defaultViewMode) =>
              setPrefs((prev) => ({ ...prev, defaultViewMode }))
            }
          />
        </div>
      </SettingsSection>
    </>
  );
}
