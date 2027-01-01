import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FieldPinRecord, PotentialUsersObservation } from '../services/fieldPins';
import {
  aggregateHouseClusters,
  buildHouseClustersGeoJson,
  DEFAULT_GROUPING_RADIUS_METERS,
  findInspectableHouseClusterItem,
  MAX_GROUPING_GPS_ACCURACY_METERS,
  type HouseClusterAggregationResult,
  type HouseClusterGeoJson,
  type InspectableHouseClusterItem,
} from '../services/houseClusters';
import { loadAllPotentialUsersObservations } from '../services/sessionStorage';

export interface UseHouseClustersOptions {
  pins: readonly FieldPinRecord[];
  pinsLoaded: boolean;
  initialGroupingRadiusMeters?: number;
  initialMaxAccuracyMeters?: number;
}

export interface UseHouseClustersResult {
  observations: readonly PotentialUsersObservation[];
  aggregationResult: HouseClusterAggregationResult;
  houseClustersGeoJson: HouseClusterGeoJson;
  isLoaded: boolean;
  loadError: string | null;
  groupingRadiusMeters: number;
  setGroupingRadiusMeters: (radiusMeters: number) => void;
  maxAccuracyMeters: number;
  selectedFeatureId: string | null;
  setSelectedFeatureId: (featureId: string | null) => void;
  selectedFeature: InspectableHouseClusterItem | null;
  multiObservationClusterCount: number;
  totalFeatureCount: number;
  refreshClusters: () => Promise<void>;
}

export function useHouseClusters({
  pins,
  pinsLoaded,
  initialGroupingRadiusMeters = DEFAULT_GROUPING_RADIUS_METERS,
  initialMaxAccuracyMeters = MAX_GROUPING_GPS_ACCURACY_METERS,
}: UseHouseClustersOptions): UseHouseClustersResult {
  const [observations, setObservations] = useState<
    readonly PotentialUsersObservation[]
  >([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [groupingRadiusMeters, setGroupingRadiusMetersState] = useState<number>(
    initialGroupingRadiusMeters,
  );
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(
    null,
  );
  const mountedRef = useRef(true);

  const puPinsSignature = useMemo(() => {
    if (!pinsLoaded) return 'pending';
    return pins
      .filter((pin) => pin.puObservation !== null)
      .map(
        (pin) =>
          `${pin.puObservation!.id}:${pin.puObservation!.estimatedCount}:${pin.updatedAt}`,
      )
      .join('|');
  }, [pins, pinsLoaded]);

  const refreshClusters = useCallback(async () => {
    try {
      const loaded = await loadAllPotentialUsersObservations();
      if (!mountedRef.current) return;
      setObservations(loaded);
      setLoadError(null);
      setIsLoaded(true);
    } catch (error) {
      if (!mountedRef.current) return;
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to load P.U. observations for House Clusters.',
      );
      setIsLoaded(true);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!pinsLoaded) return;
    void refreshClusters();
  }, [pinsLoaded, puPinsSignature, refreshClusters]);

  const setGroupingRadiusMeters = useCallback((radiusMeters: number) => {
    if (!Number.isFinite(radiusMeters) || radiusMeters < 1) return;
    setGroupingRadiusMetersState(radiusMeters);
  }, []);

  const mergedObservations = useMemo(() => {
    const seen = new Set<string>();
    const merged: PotentialUsersObservation[] = [];
    for (const obs of observations) {
      if (!seen.has(obs.id)) {
        seen.add(obs.id);
        merged.push(obs);
      }
    }
    for (const pin of pins) {
      if (pin.puObservation && !seen.has(pin.puObservation.id)) {
        seen.add(pin.puObservation.id);
        merged.push(pin.puObservation);
      }
    }
    return merged;
  }, [observations, pins]);

  const aggregationResult = useMemo(
    () =>
      aggregateHouseClusters(mergedObservations, {
        groupingRadiusMeters,
        maxAccuracyMeters: initialMaxAccuracyMeters,
      }),
    [mergedObservations, groupingRadiusMeters, initialMaxAccuracyMeters],
  );

  const houseClustersGeoJson = useMemo(
    () => buildHouseClustersGeoJson(aggregationResult, selectedFeatureId),
    [aggregationResult, selectedFeatureId],
  );

  const selectedFeature = useMemo(
    () => findInspectableHouseClusterItem(aggregationResult, selectedFeatureId),
    [aggregationResult, selectedFeatureId],
  );

  // Clear stale selection if underlying data changes and the selected cluster ID disappears
  useEffect(() => {
    if (selectedFeatureId && !selectedFeature) {
      setSelectedFeatureId(null);
    }
  }, [selectedFeatureId, selectedFeature]);

  return {
    observations,
    aggregationResult,
    houseClustersGeoJson,
    isLoaded,
    loadError,
    groupingRadiusMeters,
    setGroupingRadiusMeters,
    maxAccuracyMeters: initialMaxAccuracyMeters,
    selectedFeatureId,
    setSelectedFeatureId,
    selectedFeature,
    multiObservationClusterCount:
      aggregationResult.stats.multiObservationClusterCount,
    totalFeatureCount: houseClustersGeoJson.features.length,
    refreshClusters,
  };
}
