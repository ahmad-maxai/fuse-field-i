import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Layers,
  MapPin,
  Maximize2,
  X,
} from 'lucide-react';
import {
  APPROVED_EXPLODED_LAYER_DEFINITIONS,
  type ExplodedLayerId,
} from '../../data/mapVisualConfig';
import type { GeographicInspectionResult } from '../../services/geographicInspection';
import type { ScreenPoint } from '../../services/spatialLayers';

export interface ExplodedInspectionOverlayProps {
  pulledLayerId: ExplodedLayerId | null;
  layerVisibility: Record<ExplodedLayerId, boolean>;
  focusedLayerId: ExplodedLayerId | null;
  layerSublabels: Partial<Record<ExplodedLayerId, string>>;
  layerHasData: Record<ExplodedLayerId, boolean>;
  inspectionResult: GeographicInspectionResult | null;
  inspectedScreenPoint: ScreenPoint | null;
  onExitExplodedMode: () => void;
  onPullOutLayer: (layerId: ExplodedLayerId) => void;
  onReturnToStack: () => void;
  onToggleLayerVisibility: (layerId: ExplodedLayerId) => void;
  onFocusLayer: (layerId: ExplodedLayerId | null) => void;
  onClearInspection: () => void;
}

type CopyActionKind = 'lat' | 'lng' | 'pair';

async function copyTextSafe(value: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const el = document.createElement('textarea');
    el.value = value;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function formatInspectionTimestamp(timestampMs: number | null): string | null {
  if (timestampMs === null || !Number.isFinite(timestampMs)) return null;
  try {
    return new Date(timestampMs).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

const COMPACT_LAYER_SHORT_LABELS: Record<ExplodedLayerId, string> = {
  'base-map': 'Base Map',
  'users-per-neighbourhood': 'Neighbourhoods',
  routes: 'Routes',
  'network-strength': 'Network',
  'house-clusters': 'House Clusters',
};

export function ExplodedInspectionOverlay({
  pulledLayerId,
  layerVisibility,
  focusedLayerId,
  layerSublabels,
  layerHasData,
  inspectionResult,
  inspectedScreenPoint,
  onExitExplodedMode,
  onPullOutLayer,
  onReturnToStack,
  onToggleLayerVisibility,
  onFocusLayer,
  onClearInspection,
}: ExplodedInspectionOverlayProps) {
  const shouldReduceMotion = useReducedMotion();
  const [stackDrawerExpanded, setStackDrawerExpanded] = useState(true);
  const [copiedKind, setCopiedKind] = useState<CopyActionKind | null>(null);

  useEffect(() => {
    if (!copiedKind) return;
    const timer = window.setTimeout(() => setCopiedKind(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedKind]);

  const activeLayerDef = pulledLayerId
    ? APPROVED_EXPLODED_LAYER_DEFINITIONS.find((l) => l.id === pulledLayerId) ??
      null
    : null;

  const visibleCount = APPROVED_EXPLODED_LAYER_DEFINITIONS.filter(
    (l) => layerVisibility[l.id],
  ).length;

  async function handleCopy(kind: CopyActionKind) {
    if (!inspectionResult) return;
    const text =
      kind === 'lat'
        ? inspectionResult.formattedLatitude
        : kind === 'lng'
          ? inspectionResult.formattedLongitude
          : inspectionResult.formattedPair;
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedKind(kind);
    }
  }

  const transition = shouldReduceMotion
    ? { duration: 0.06 }
    : { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <div
      data-exploded-mode-overlay
      className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between text-[#E8EAED]"
    >
      {/* Geographic Crosshair Target Pin pinned to inspected WGS84 coordinates */}
      {inspectionResult && inspectedScreenPoint ? (
        <div
          aria-hidden="true"
          style={{
            transform: `translate3d(${inspectedScreenPoint.x.toFixed(1)}px, ${inspectedScreenPoint.y.toFixed(1)}px, 0)`,
          }}
          className="pointer-events-none fixed top-0 left-0 z-20 -translate-x-1/2 -translate-y-1/2"
        >
          <div className="relative flex h-9 w-9 items-center justify-center">
            <span className="h-7 w-7 rounded-full border border-[#E8EAED] bg-[#202124]/60 shadow-[0_2px_10px_rgba(0,0,0,0.45)]" />
            <span className="absolute h-2 w-2 rounded-full bg-[#E8EAED]" />
          </div>
        </div>
      ) : null}

      {/* Top Navigation Bar */}
      <header className="pointer-events-none flex w-full items-start justify-between gap-2 px-3 pt-[max(12px,calc(var(--safe-top)+12px))] pl-[max(12px,calc(var(--safe-left)+12px))] pr-[max(12px,calc(var(--safe-right)+12px))]">
        <button
          type="button"
          data-testid="exploded-back-btn"
          aria-label="Back to Area Covered"
          onClick={onExitExplodedMode}
          className="circle-control pointer-events-auto flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] shrink-0 items-center justify-center border border-[rgba(255,255,255,0.12)] bg-[#303134] text-[#E8EAED] shadow-[0_4px_14px_rgba(0,0,0,0.34)] transition-colors hover:bg-[#3C4043] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </button>

        {/* Active Layer / Exploded Mode Identity */}
        <div className="pointer-events-auto flex min-h-[44px] min-w-0 items-center gap-2 rounded-full border border-[rgba(255,255,255,0.12)] bg-[#303134] px-4 py-1.5 shadow-[0_4px_14px_rgba(0,0,0,0.34)]">
          <div className="min-w-0 text-center">
            <p className="truncate text-[13.5px] font-semibold leading-tight text-[#E8EAED]">
              {activeLayerDef
                ? `0${activeLayerDef.order} · ${activeLayerDef.label}`
                : 'Exploded Mode'}
            </p>
            <p className="truncate text-[10.5px] leading-tight text-[#E8EAED]/70">
              {activeLayerDef
                ? layerSublabels[activeLayerDef.id] ?? activeLayerDef.emptyState
                : `${visibleCount}/5 layers · Tap a layer to expand`}
            </p>
          </div>
        </div>

        {/* Return to Complete Stack CTA when pulled out, else spacer */}
        {pulledLayerId !== null ? (
          <button
            type="button"
            data-testid="exploded-return-stack-btn"
            aria-label="Return to full exploded stack"
            onClick={onReturnToStack}
            className="pointer-events-auto inline-flex h-[44px] min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-[rgba(255,255,255,0.12)] bg-[#3C4043] px-3.5 text-[12px] font-semibold whitespace-nowrap text-[#E8EAED] shadow-[0_4px_14px_rgba(0,0,0,0.34)] transition-colors hover:bg-[#5F6368] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
          >
            <Layers className="h-4 w-4 shrink-0" strokeWidth={1.9} />
            <span>Stack</span>
          </button>
        ) : (
          <span
            aria-hidden="true"
            className="h-[44px] w-[44px] shrink-0"
          />
        )}
      </header>

      {/* Bottom Dock Area: Long-press Inspection Panel + Layer Stack / Pulled Switcher */}
      <div className="pointer-events-none flex w-full flex-col items-center gap-2 px-2.5 pb-[max(12px,calc(var(--safe-bottom)+10px))] min-[412px]:px-3">
        {/* Long-Press Geographic & Feature Inspection Sheet */}
        <AnimatePresence>
          {inspectionResult ? (
            <motion.section
              key="geographic-inspection-card"
              data-testid="geographic-inspection-panel"
              aria-label="Geographic Location Inspection"
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 12, scale: 0.985 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 8, scale: 0.985 }
              }
              transition={transition}
              className="squircle-panel pointer-events-auto w-full max-w-[480px] overflow-hidden border border-[rgba(255,255,255,0.12)] bg-[#303134] px-3.5 py-3 text-[#E8EAED] shadow-[0_8px_22px_rgba(0,0,0,0.42)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <MapPin
                      className="h-3.5 w-3.5 shrink-0 text-[#E8EAED]/75"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <span className="truncate text-[11.5px] font-medium text-[#E8EAED]/75">
                      {inspectionResult.feature
                        ? `${inspectionResult.feature.layerName} · ${inspectionResult.feature.featureKindLabel}`
                        : `${inspectionResult.activeLayerName} · Coordinates`}
                    </span>
                  </div>
                  {inspectionResult.locationName ? (
                    <p className="mt-0.5 truncate text-[14px] font-semibold text-[#E8EAED]">
                      {inspectionResult.locationName}
                    </p>
                  ) : null}
                </div>

                <button
                  type="button"
                  aria-label="Close location inspection"
                  onClick={onClearInspection}
                  className="circle-control flex h-8 w-8 min-h-[32px] min-w-[32px] shrink-0 items-center justify-center border border-[rgba(255,255,255,0.12)] bg-[#3C4043] text-[#E8EAED] hover:bg-[#5F6368]"
                >
                  <X className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>

              {/* Coordinates Grid */}
              <div className="mt-2.5 grid grid-cols-2 divide-x divide-[rgba(255,255,255,0.12)] border-y border-[rgba(255,255,255,0.12)] py-2">
                <div className="pr-3">
                  <p className="text-[10.5px] text-[#E8EAED]/65">Latitude (WGS84)</p>
                  <p
                    data-testid="inspected-lat"
                    className="font-mono-tabular mt-0.5 text-[13.5px] font-semibold text-[#E8EAED]"
                  >
                    {inspectionResult.formattedLatitude}
                  </p>
                </div>
                <div className="pl-3">
                  <p className="text-[10.5px] text-[#E8EAED]/65">Longitude (WGS84)</p>
                  <p
                    data-testid="inspected-lng"
                    className="font-mono-tabular mt-0.5 text-[13.5px] font-semibold text-[#E8EAED]"
                  >
                    {inspectionResult.formattedLongitude}
                  </p>
                </div>
              </div>

              {/* Recorded Feature Metadata OR Honest Unavailable Indication */}
              {inspectionResult.feature ? (
                <div className="mt-2 space-y-1 text-[12px]">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[#E8EAED]/65">
                      {inspectionResult.feature.primaryMetricLabel}
                    </span>
                    <span className="text-right font-semibold text-[#E8EAED]">
                      {inspectionResult.feature.primaryMetricValue}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-[#E8EAED]/72">
                    {[
                      formatInspectionTimestamp(
                        inspectionResult.feature.recordedAt,
                      ),
                      inspectionResult.feature.sessionName
                        ? `Session: ${inspectionResult.feature.sessionName}`
                        : null,
                      inspectionResult.feature.gpsAccuracyMeters !== null
                        ? `GPS ±${Math.round(inspectionResult.feature.gpsAccuracyMeters)} m`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Recorded field observation'}
                  </p>
                  {inspectionResult.feature.secondaryDetail ? (
                    <p className="text-[11px] leading-snug text-[#E8EAED]/68">
                      {inspectionResult.feature.secondaryDetail}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p
                  data-testid="inspection-empty-feature"
                  className="mt-2 text-[11.5px] leading-snug text-[#E8EAED]/72"
                >
                  {inspectionResult.emptyReason ??
                    'No recorded feature found at this location.'}
                </p>
              )}

              {/* Three Coordinate Copy Actions */}
              <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  data-testid="copy-lat-btn"
                  onClick={() => {
                    void handleCopy('lat');
                  }}
                  className="flex min-h-[38px] items-center justify-center gap-1 rounded-[10px] border border-[rgba(255,255,255,0.12)] bg-[#3C4043] px-2 text-[11px] font-medium text-[#E8EAED] transition-colors hover:bg-[#5F6368] focus-visible:outline-2 focus-visible:outline-[#E8EAED]"
                >
                  {copiedKind === 'lat' ? (
                    <Check className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {copiedKind === 'lat' ? 'Copied' : 'Copy Lat'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="copy-lng-btn"
                  onClick={() => {
                    void handleCopy('lng');
                  }}
                  className="flex min-h-[38px] items-center justify-center gap-1 rounded-[10px] border border-[rgba(255,255,255,0.12)] bg-[#3C4043] px-2 text-[11px] font-medium text-[#E8EAED] transition-colors hover:bg-[#5F6368] focus-visible:outline-2 focus-visible:outline-[#E8EAED]"
                >
                  {copiedKind === 'lng' ? (
                    <Check className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {copiedKind === 'lng' ? 'Copied' : 'Copy Lng'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="copy-pair-btn"
                  onClick={() => {
                    void handleCopy('pair');
                  }}
                  className="flex min-h-[38px] items-center justify-center gap-1 rounded-[10px] border border-[rgba(255,255,255,0.12)] bg-[#3C4043] px-2 text-[11px] font-medium text-[#E8EAED] transition-colors hover:bg-[#5F6368] focus-visible:outline-2 focus-visible:outline-[#E8EAED]"
                >
                  {copiedKind === 'pair' ? (
                    <Check className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {copiedKind === 'pair' ? 'Copied' : 'Copy Pair'}
                  </span>
                </button>
              </div>
            </motion.section>
          ) : null}
        </AnimatePresence>

        {/* Stack Overview Controls vs Pulled-Out Layer Switcher */}
        <AnimatePresence mode="wait" initial={false}>
          {pulledLayerId === null ? (
            <motion.section
              key="exploded-stack-controls"
              aria-label="Spatial layer stack controls"
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
              transition={transition}
              className="squircle-panel pointer-events-auto w-full max-w-[480px] overflow-hidden border border-[rgba(255,255,255,0.12)] bg-[#303134]/95 shadow-[0_6px_20px_rgba(0,0,0,0.38)]"
            >
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold text-[#E8EAED]">
                    Spatial Layer Stack (5 Layers)
                  </p>
                  <p className="truncate text-[10.5px] text-[#E8EAED]/65">
                    Tap any layer to pull out · Long-press map for coordinates
                  </p>
                </div>
                <button
                  type="button"
                  aria-expanded={stackDrawerExpanded}
                  onClick={() => setStackDrawerExpanded((prev) => !prev)}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full border border-[rgba(255,255,255,0.12)] bg-[#3C4043] px-2.5 text-[11px] font-medium text-[#E8EAED] hover:bg-[#5F6368]"
                >
                  <span>{stackDrawerExpanded ? 'Collapse' : 'Layers'}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-150 ${
                      stackDrawerExpanded ? 'rotate-180' : 'rotate-0'
                    }`}
                  />
                </button>
              </div>

              {stackDrawerExpanded ? (
                <div className="max-h-[min(220px,29dvh)] divide-y divide-[rgba(255,255,255,0.12)] overflow-y-auto border-t border-[rgba(255,255,255,0.12)]">
                  {APPROVED_EXPLODED_LAYER_DEFINITIONS.map((layer) => {
                    const isVisible = layerVisibility[layer.id];
                    const isFocused = focusedLayerId === layer.id;
                    return (
                      <div
                        key={layer.id}
                        className={`flex items-center justify-between gap-2 px-3.5 py-2 transition-colors ${
                          isFocused ? 'bg-[#3C4043]/65' : 'hover:bg-[#3C4043]/35'
                        }`}
                      >
                        <button
                          type="button"
                          data-testid={`pull-layer-${layer.id}`}
                          onClick={() => onPullOutLayer(layer.id)}
                          onMouseEnter={() => onFocusLayer(layer.id)}
                          onMouseLeave={() => onFocusLayer(null)}
                          className="flex min-h-[38px] min-w-0 flex-1 items-center justify-between gap-2 text-left focus-visible:outline-2 focus-visible:outline-[#E8EAED]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono-tabular text-[11px] text-[#E8EAED]/65">
                                0{layer.order}
                              </span>
                              <span className="truncate text-[12.5px] font-medium text-[#E8EAED]">
                                {layer.label}
                              </span>
                            </div>
                            <p className="truncate pl-5 text-[10.5px] text-[#E8EAED]/65">
                              {layerSublabels[layer.id] ?? layer.emptyState}
                            </p>
                          </div>

                          <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] font-medium text-[#E8EAED]/75">
                            <Maximize2 className="h-3 w-3" aria-hidden="true" />
                            <span>Inspect</span>
                          </span>
                        </button>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={isVisible}
                          aria-label={`Toggle ${layer.label} visibility`}
                          onClick={() => onToggleLayerVisibility(layer.id)}
                          className={`flex h-9 w-9 min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-[#E8EAED] ${
                            isVisible
                              ? 'border-[rgba(255,255,255,0.16)] bg-[#3C4043] text-[#E8EAED] hover:bg-[#5F6368]'
                              : 'border-[rgba(255,255,255,0.12)] bg-transparent text-[#E8EAED]/45 hover:bg-[#3C4043]/50'
                          }`}
                        >
                          {isVisible ? (
                            <Eye className="h-3.5 w-3.5" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </motion.section>
          ) : (
            <motion.section
              key="pulled-layer-switcher"
              aria-label="Expanded layer switcher"
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
              transition={transition}
              className="w-full max-w-[480px] space-y-2"
            >
              {/* Honest empty/unavailable notice when inspecting an unpopulated layer */}
              {!layerHasData[pulledLayerId] ? (
                <div className="squircle-card pointer-events-auto border border-[rgba(255,255,255,0.12)] bg-[#303134]/95 px-3.5 py-2 text-[11.5px] text-[#E8EAED]/80 shadow-[0_4px_14px_rgba(0,0,0,0.3)]">
                  {pulledLayerId === 'users-per-neighbourhood'
                    ? 'Users per Neighbourhood: No verified neighbourhood dataset is available. P.U. estimates are not shown as confirmed residents.'
                    : `${activeLayerDef?.label ?? 'Layer'}: ${layerSublabels[pulledLayerId] ?? 'No geographic records available'}. Long-press anywhere to inspect WGS84 coordinates.`}
                </div>
              ) : null}

              <div className="squircle-panel pointer-events-auto border border-[rgba(255,255,255,0.12)] bg-[#303134]/95 px-2.5 py-2 shadow-[0_6px_20px_rgba(0,0,0,0.38)]">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 clipmax-scroll">
                  {APPROVED_EXPLODED_LAYER_DEFINITIONS.map((layer) => {
                    const isSelected = pulledLayerId === layer.id;
                    return (
                      <button
                        key={layer.id}
                        type="button"
                        data-testid={`switch-layer-${layer.id}`}
                        aria-pressed={isSelected}
                        onClick={() => onPullOutLayer(layer.id)}
                        className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-[12px] border px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#E8EAED] ${
                          isSelected
                            ? 'border-[rgba(232,234,237,0.45)] bg-[#E8EAED] text-[#202124]'
                            : 'border-[rgba(255,255,255,0.12)] bg-[#3C4043] text-[#E8EAED] hover:bg-[#5F6368]'
                        }`}
                      >
                        <span className="font-mono-tabular opacity-75">
                          0{layer.order}
                        </span>
                        <span>{COMPACT_LAYER_SHORT_LABELS[layer.id]}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 px-1 text-[10.5px] text-[#E8EAED]/65">
                  Long-press map anywhere to inspect location &amp; copy WGS84 coordinates
                </p>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
