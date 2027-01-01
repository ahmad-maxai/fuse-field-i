import {
  APPROVED_EXPLODED_LAYER_DEFINITIONS,
  type ExplodedLayerId,
} from '../data/mapVisualConfig';
import type { AnalyticsComputationResult } from './analyticsEngine';
import type { FieldPinRecord } from './fieldPins';
import {
  haversineDistanceMeters,
  type RouteLineProperties,
  type RoutePointProperties,
} from './gpsRecording';
import type {
  HouseClusterRecord,
  UngroupedPuObservationRecord,
} from './houseClusters';
import { formatNetworkOperatorLabel } from './networkMonitoring';

export interface InspectedLatLng {
  latitude: number;
  longitude: number;
}

export interface InspectedFeatureDetail {
  layerId: ExplodedLayerId | 'pins';
  layerName: string;
  featureKindLabel: string;
  recordedAt: number | null;
  sessionId: string | null;
  sessionName: string | null;
  gpsAccuracyMeters: number | null;
  distanceFromPressMeters: number;
  primaryMetricLabel: string;
  primaryMetricValue: string;
  secondaryDetail: string | null;
  isUnverifiedEstimate?: boolean;
}

export interface GeographicInspectionResult {
  latitude: number;
  longitude: number;
  formattedLatitude: string;
  formattedLongitude: string;
  formattedPair: string;
  locationName: string | null;
  activeLayerId: ExplodedLayerId | 'all';
  activeLayerName: string;
  feature: InspectedFeatureDetail | null;
  emptyReason: string | null;
}

export function formatWgs84Coord(value: number, precision = 6): string {
  if (!Number.isFinite(value)) return '0.000000';
  return value.toFixed(precision);
}

export function formatWgs84CoordinatePair(
  latitude: number,
  longitude: number,
  precision = 6,
): string {
  return `${formatWgs84Coord(latitude, precision)}, ${formatWgs84Coord(longitude, precision)}`;
}

export function computeInspectionSearchRadiusMeters(zoom: number): number {
  if (!Number.isFinite(zoom)) return 65;
  const raw = 24 * Math.pow(2, Math.max(0, 16 - zoom));
  return Math.max(25, Math.min(350, raw));
}

function pointToSegmentDistanceMeters(
  targetLat: number,
  targetLng: number,
  aLng: number,
  aLat: number,
  bLng: number,
  bLat: number,
): number {
  // Approximate flat equirectangular projection over short field segments for closest fraction t
  const cosLat = Math.cos(((targetLat + aLat + bLat) / 3) * (Math.PI / 180));
  const dx = (bLng - aLng) * cosLat;
  const dy = bLat - aLat;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-14) {
    return haversineDistanceMeters(targetLat, targetLng, aLat, aLng);
  }
  const px = (targetLng - aLng) * cosLat;
  const py = targetLat - aLat;
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq));
  const projLng = aLng + t * (bLng - aLng);
  const projLat = aLat + t * (bLat - aLat);
  return haversineDistanceMeters(targetLat, targetLng, projLat, projLng);
}

export interface TileQueryableMap {
  queryRenderedFeatures: (
    bbox: [[number, number], [number, number]],
  ) => Array<{
    sourceLayer?: string;
    properties?: Record<string, unknown> | null;
  }>;
}

/**
 * Shared tile feature label lookup used by Main Map and Area Covered long-press inspection.
 * Returns null honestly when no rendered place/road/POI/water name is present beneath the press.
 */
export function queryTileLocationName(
  map: TileQueryableMap,
  point: [number, number],
): string | null {
  try {
    const bbox: [[number, number], [number, number]] = [
      [point[0] - 14, point[1] - 14],
      [point[0] + 14, point[1] + 14],
    ];
    const features = map.queryRenderedFeatures(bbox);
    for (const feature of features) {
      const sourceLayer =
        typeof feature.sourceLayer === 'string' ? feature.sourceLayer : '';
      if (
        sourceLayer !== 'place' &&
        sourceLayer !== 'transportation_name' &&
        sourceLayer !== 'poi' &&
        sourceLayer !== 'water_name'
      ) {
        continue;
      }
      const props = feature.properties ?? undefined;
      const nameCandidate = props?.['name:en'] ?? props?.name;
      if (typeof nameCandidate === 'string' && nameCandidate.trim().length > 0) {
        return nameCandidate.trim();
      }
    }
  } catch {
    // Ignore tile query failures gracefully
  }
  return null;
}

function resolveLayerLabel(
  layerId: ExplodedLayerId | 'all',
  contextLabel?: string,
): string {
  if (layerId === 'all') return contextLabel?.trim() || 'Exploded Stack';
  return (
    APPROVED_EXPLODED_LAYER_DEFINITIONS.find((l) => l.id === layerId)?.label ??
    layerId
  );
}

function buildSessionNameMap(
  analytics: AnalyticsComputationResult,
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const s of analytics.matchingSessions) {
    map[s.id] = s.title;
  }
  return map;
}

function matchClosestHouseClusterFeature(
  lat: number,
  lng: number,
  analytics: AnalyticsComputationResult,
  maxDistanceMeters: number,
  sessionNames: Record<string, string>,
): InspectedFeatureDetail | null {
  let bestCluster: { record: HouseClusterRecord; distance: number } | null =
    null;

  for (const cluster of analytics.houseClustersResult.clusters) {
    const dist = haversineDistanceMeters(
      lat,
      lng,
      cluster.centroidLatitude,
      cluster.centroidLongitude,
    );
    if (
      dist <= maxDistanceMeters &&
      (!bestCluster || dist < bestCluster.distance)
    ) {
      bestCluster = { record: cluster, distance: dist };
    }
  }

  let bestUngrouped: {
    record: UngroupedPuObservationRecord;
    distance: number;
  } | null = null;

  for (const obs of analytics.houseClustersResult.ungroupedObservations) {
    const dist = haversineDistanceMeters(lat, lng, obs.latitude, obs.longitude);
    if (
      dist <= maxDistanceMeters &&
      (!bestUngrouped || dist < bestUngrouped.distance)
    ) {
      bestUngrouped = { record: obs, distance: dist };
    }
  }

  if (
    bestCluster &&
    (!bestUngrouped || bestCluster.distance <= bestUngrouped.distance)
  ) {
    const c = bestCluster.record;
    const primarySessionId = c.sessionIds[0] ?? null;
    return {
      layerId: 'house-clusters',
      layerName: 'House Clusters',
      featureKindLabel:
        c.kind === 'observation-cluster'
          ? `P.U. Cluster (${c.puObservationCount} obs)`
          : 'Single P.U. Observation',
      recordedAt: c.lastRecordedAt,
      sessionId: primarySessionId,
      sessionName: primarySessionId
        ? sessionNames[primarySessionId] ?? primarySessionId
        : null,
      gpsAccuracyMeters: c.meanAccuracyMeters,
      distanceFromPressMeters: bestCluster.distance,
      primaryMetricLabel: 'Estimated P.U. (Unverified)',
      primaryMetricValue: `~${c.estimatedPuTotal} potential users (unverified)`,
      secondaryDetail: `${c.puObservationCount} ${c.puObservationCount === 1 ? 'observation' : 'observations'} · Not confirmed resident/house counts`,
      isUnverifiedEstimate: true,
    };
  }

  if (bestUngrouped) {
    const u = bestUngrouped.record;
    return {
      layerId: 'house-clusters',
      layerName: 'House Clusters',
      featureKindLabel: 'Ungrouped P.U. Observation',
      recordedAt: u.recordedAt,
      sessionId: u.sessionId,
      sessionName: u.sessionId
        ? sessionNames[u.sessionId] ?? u.sessionId
        : null,
      gpsAccuracyMeters: u.accuracyMeters,
      distanceFromPressMeters: bestUngrouped.distance,
      primaryMetricLabel: 'Estimated P.U. (Unverified)',
      primaryMetricValue: `~${u.estimatedCount} potential users (unverified)`,
      secondaryDetail: u.reasonLabel,
      isUnverifiedEstimate: true,
    };
  }

  return null;
}

function scoreSignalTierValue(tier: string): number | null {
  switch (tier) {
    case 'strong':
      return 1;
    case 'moderate':
      return 0.68;
    case 'weak':
      return 0.36;
    case 'loss':
      return 0.1;
    default:
      return null;
  }
}

function tierLabelFromScore(score: number): string {
  if (score >= 0.82) return 'Strong';
  if (score >= 0.52) return 'Moderate';
  if (score >= 0.24) return 'Weak';
  return 'Loss';
}

function matchClosestNetworkFeature(
  lat: number,
  lng: number,
  analytics: AnalyticsComputationResult,
  maxDistanceMeters: number,
  sessionNames: Record<string, string>,
): InspectedFeatureDetail | null {
  let best: {
    props: (typeof analytics.filteredNetworkGeoJson.features)[number]['properties'];
    lat: number;
    lng: number;
    distance: number;
  } | null = null;

  for (const feature of analytics.filteredNetworkGeoJson.features) {
    const [fLng, fLat] = feature.geometry.coordinates;
    const dist = haversineDistanceMeters(lat, lng, fLat, fLng);
    if (dist <= maxDistanceMeters && (!best || dist < best.distance)) {
      best = { props: feature.properties, lat: fLat, lng: fLng, distance: dist };
    }
  }

  if (!best) return null;
  const p = best.props;
  const typeParts: string[] = [];
  if (p.activeTransport && p.activeTransport !== 'unavailable') {
    typeParts.push(p.activeTransport.toUpperCase());
  }
  if (p.networkGeneration && p.networkGeneration !== 'Unavailable') {
    typeParts.push(p.networkGeneration);
  }
  if (p.cellularNetworkType && p.cellularNetworkType !== 'Unavailable') {
    typeParts.push(p.cellularNetworkType);
  }

  let nearbyScoreSum = 0;
  let nearbyScoreCount = 0;
  let nearbyRsrpSum = 0;
  let nearbyRsrpCount = 0;
  for (const feature of analytics.filteredNetworkGeoJson.features) {
    const [fLng, fLat] = feature.geometry.coordinates;
    if (haversineDistanceMeters(best.lat, best.lng, fLat, fLng) <= 55) {
      const score = scoreSignalTierValue(feature.properties.signalTier);
      if (score !== null) {
        nearbyScoreSum += score;
        nearbyScoreCount += 1;
      }
      if (
        typeof feature.properties.rsrp === 'number' &&
        Number.isFinite(feature.properties.rsrp)
      ) {
        nearbyRsrpSum += feature.properties.rsrp;
        nearbyRsrpCount += 1;
      }
    }
  }

  const avgText =
    nearbyScoreCount > 1
      ? ` · Local avg (${nearbyScoreCount} obs): ${
          nearbyRsrpCount > 0
            ? `${Math.round(nearbyRsrpSum / nearbyRsrpCount)} dBm (${tierLabelFromScore(nearbyScoreSum / nearbyScoreCount)})`
            : tierLabelFromScore(nearbyScoreSum / nearbyScoreCount)
        }`
      : '';

  return {
    layerId: 'network-strength',
    layerName: 'Network Strength',
    featureKindLabel:
      typeParts.length > 0
        ? `Network Observation (${typeParts.join(' · ')})`
        : 'Network Observation',
    recordedAt: p.timestamp,
    sessionId: p.sessionId,
    sessionName: sessionNames[p.sessionId] ?? p.sessionId,
    gpsAccuracyMeters: p.gpsAccuracyMeters,
    distanceFromPressMeters: best.distance,
    primaryMetricLabel: 'Individual Observation',
    primaryMetricValue: p.signalLabel || p.signalTier,
    secondaryDetail: `Operator: ${formatNetworkOperatorLabel(p.operatorName)} · Tier: ${p.signalTier}${avgText}`,
  };
}

function matchClosestRouteFeature(
  lat: number,
  lng: number,
  analytics: AnalyticsComputationResult,
  maxDistanceMeters: number,
): InspectedFeatureDetail | null {
  let bestLine: {
    props: RouteLineProperties;
    distance: number;
  } | null = null;

  let bestPoint: {
    props: RoutePointProperties;
    distance: number;
  } | null = null;

  for (const feature of analytics.filteredRoutesGeoJson.features) {
    if (
      feature.geometry.type === 'LineString' &&
      'pointCount' in feature.properties
    ) {
      const coords = feature.geometry.coordinates;
      for (let i = 0; i < coords.length - 1; i++) {
        const [aLng, aLat] = coords[i];
        const [bLng, bLat] = coords[i + 1];
        const dist = pointToSegmentDistanceMeters(
          lat,
          lng,
          aLng,
          aLat,
          bLng,
          bLat,
        );
        if (
          dist <= maxDistanceMeters &&
          (!bestLine || dist < bestLine.distance)
        ) {
          bestLine = { props: feature.properties, distance: dist };
        }
      }
    } else if (
      feature.geometry.type === 'Point' &&
      'timestamp' in feature.properties
    ) {
      const [pLng, pLat] = feature.geometry.coordinates;
      const dist = haversineDistanceMeters(lat, lng, pLat, pLng);
      if (
        dist <= maxDistanceMeters &&
        (!bestPoint || dist < bestPoint.distance)
      ) {
        bestPoint = { props: feature.properties, distance: dist };
      }
    }
  }

  if (bestLine && (!bestPoint || bestLine.distance <= bestPoint.distance)) {
    const p = bestLine.props;
    const distanceLabel =
      p.distanceMeters >= 1000
        ? `${(p.distanceMeters / 1000).toFixed(2)} km`
        : `${Math.round(p.distanceMeters)} m`;
    return {
      layerId: 'routes',
      layerName: 'Routes',
      featureKindLabel: p.interrupted
        ? 'GPS Route Segment (gap-separated)'
        : `GPS Route Track (${p.sessionStatus})`,
      recordedAt: p.endedAt || p.startedAt,
      sessionId: p.sessionId,
      sessionName: p.sessionTitle,
      gpsAccuracyMeters: null,
      distanceFromPressMeters: bestLine.distance,
      primaryMetricLabel: 'Track Segment',
      primaryMetricValue: `${distanceLabel} · ${p.pointCount} GPS samples`,
      secondaryDetail: p.gapBroken
        ? 'Split across recording gap (no fabricated interpolation)'
        : null,
    };
  }

  if (bestPoint) {
    const p = bestPoint.props;
    return {
      layerId: 'routes',
      layerName: 'Routes',
      featureKindLabel: `GPS Fix Point (${p.kind})`,
      recordedAt: p.timestamp,
      sessionId: p.sessionId,
      sessionName: p.sessionTitle,
      gpsAccuracyMeters: null,
      distanceFromPressMeters: bestPoint.distance,
      primaryMetricLabel: 'Session Status',
      primaryMetricValue: p.sessionStatus,
      secondaryDetail: null,
    };
  }

  return null;
}

function matchClosestPinFeature(
  lat: number,
  lng: number,
  analytics: AnalyticsComputationResult,
  maxDistanceMeters: number,
  sessionNames: Record<string, string>,
): InspectedFeatureDetail | null {
  let bestPin: { pin: FieldPinRecord; distance: number } | null = null;
  for (const pin of analytics.filteredPins) {
    const dist = haversineDistanceMeters(lat, lng, pin.latitude, pin.longitude);
    if (dist <= maxDistanceMeters && (!bestPin || dist < bestPin.distance)) {
      bestPin = { pin, distance: dist };
    }
  }
  if (!bestPin) return null;
  const p = bestPin.pin;
  return {
    layerId: 'pins',
    layerName: 'Recorded Pin',
    featureKindLabel:
      p.kind === 'quick-capture'
        ? 'Quick Capture Pin'
        : p.kind === 'observation'
          ? 'Field Observation Pin'
          : 'Waypoint Pin',
    recordedAt: p.createdAt,
    sessionId: p.sessionId,
    sessionName: p.sessionId ? sessionNames[p.sessionId] ?? p.sessionId : null,
    gpsAccuracyMeters: p.accuracyMeters,
    distanceFromPressMeters: bestPin.distance,
    primaryMetricLabel: 'Recorded Title',
    primaryMetricValue: p.title,
    secondaryDetail:
      p.potentialUsers !== null
        ? `Estimated P.U.: ~${p.potentialUsers} (unverified)`
        : p.note,
    isUnverifiedEstimate: p.potentialUsers !== null,
  };
}

export function inspectGeographicLocation({
  latitude,
  longitude,
  activeLayerId,
  analytics,
  renderedLocationName = null,
  zoom = 15,
  contextLabel,
}: {
  latitude: number;
  longitude: number;
  activeLayerId: ExplodedLayerId | 'all';
  analytics: AnalyticsComputationResult;
  renderedLocationName?: string | null;
  zoom?: number;
  contextLabel?: string;
}): GeographicInspectionResult {
  const maxDistanceMeters = computeInspectionSearchRadiusMeters(zoom);
  const sessionNames = buildSessionNameMap(analytics);
  const trimmedName =
    typeof renderedLocationName === 'string' &&
    renderedLocationName.trim().length > 0
      ? renderedLocationName.trim()
      : null;

  let feature: InspectedFeatureDetail | null = null;
  let emptyReason: string | null = null;

  if (activeLayerId === 'users-per-neighbourhood') {
    const matchedPu = matchClosestHouseClusterFeature(
      latitude,
      longitude,
      analytics,
      maxDistanceMeters,
      sessionNames,
    );
    if (matchedPu) {
      feature = {
        ...matchedPu,
        layerId: 'users-per-neighbourhood',
        layerName: 'Users per Neighbourhood (Spatial P.U.)',
        featureKindLabel: 'Spatial P.U. Distribution (Unverified)',
        secondaryDetail: `${matchedPu.secondaryDetail ?? ''} · No verified neighbourhood boundaries loaded`.replace(/^\s*·\s*/, ''),
        isUnverifiedEstimate: true,
      };
    } else {
      emptyReason =
        'No spatial P.U. observation found here. No verified neighbourhood dataset loaded.';
    }
  } else if (activeLayerId === 'base-map') {
    emptyReason = trimmedName
      ? 'Base Map geographic coordinates captured.'
      : 'No recorded overlay feature targeted on Base Map.';
  } else if (activeLayerId === 'routes') {
    feature = matchClosestRouteFeature(
      latitude,
      longitude,
      analytics,
      maxDistanceMeters,
    );
    if (!feature) {
      emptyReason = 'No recorded GPS route found within inspection radius.';
    }
  } else if (activeLayerId === 'network-strength') {
    feature = matchClosestNetworkFeature(
      latitude,
      longitude,
      analytics,
      maxDistanceMeters,
      sessionNames,
    );
    if (!feature) {
      emptyReason =
        'No recorded network measurement found at this location.';
    }
  } else if (activeLayerId === 'house-clusters') {
    feature = matchClosestHouseClusterFeature(
      latitude,
      longitude,
      analytics,
      maxDistanceMeters,
      sessionNames,
    );
    if (!feature) {
      emptyReason = 'No P.U. observation or House Cluster found at this point.';
    }
  } else {
    // Full Exploded Stack overview ('all'): match closest real field intelligence record
    const candidates = [
      matchClosestHouseClusterFeature(
        latitude,
        longitude,
        analytics,
        maxDistanceMeters,
        sessionNames,
      ),
      matchClosestNetworkFeature(
        latitude,
        longitude,
        analytics,
        maxDistanceMeters,
        sessionNames,
      ),
      matchClosestRouteFeature(
        latitude,
        longitude,
        analytics,
        maxDistanceMeters,
      ),
      matchClosestPinFeature(
        latitude,
        longitude,
        analytics,
        maxDistanceMeters,
        sessionNames,
      ),
    ].filter((c): c is InspectedFeatureDetail => c !== null);

    candidates.sort(
      (a, b) => a.distanceFromPressMeters - b.distanceFromPressMeters,
    );
    feature = candidates[0] ?? null;
    if (!feature) {
      emptyReason = 'No recorded field feature found at this location.';
    }
  }

  return {
    latitude,
    longitude,
    formattedLatitude: formatWgs84Coord(latitude, 6),
    formattedLongitude: formatWgs84Coord(longitude, 6),
    formattedPair: formatWgs84CoordinatePair(latitude, longitude, 6),
    locationName: trimmedName,
    activeLayerId,
    activeLayerName: resolveLayerLabel(activeLayerId, contextLabel),
    feature,
    emptyReason,
  };
}
