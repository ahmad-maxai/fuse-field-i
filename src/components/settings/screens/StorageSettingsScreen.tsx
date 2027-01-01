import { useEffect, useState } from 'react';
import {
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsSection,
} from '../shared';

export interface StorageSettingsScreenProps {
  sessionCount: number;
  gpsSampleCount: number;
  pinCount: number;
  networkMeasurementCount: number;
  unsyncedCount: number;
  syncedCount: number;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) {
    return 'Unavailable';
  }
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function StorageSettingsScreen({
  sessionCount,
  gpsSampleCount,
  pinCount,
  networkMeasurementCount,
  unsyncedCount,
  syncedCount,
}: StorageSettingsScreenProps) {
  const [usageBytes, setUsageBytes] = useState<number | null>(null);
  const [quotaBytes, setQuotaBytes] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
      return;
    }
    navigator.storage
      .estimate()
      .then((estimate) => {
        if (cancelled) return;
        setUsageBytes(
          typeof estimate.usage === 'number' ? estimate.usage : null,
        );
        setQuotaBytes(
          typeof estimate.quota === 'number' ? estimate.quota : null,
        );
      })
      .catch(() => {
        if (!cancelled) {
          setUsageBytes(null);
          setQuotaBytes(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <SettingsSection title="Device Storage Overview">
        <SettingsInfoRow
          label="Estimated app storage used"
          description="Measured from local IndexedDB and browser storage"
          value={formatBytes(usageBytes)}
          monoValue
        />
        <SettingsInfoRow
          label="Estimated storage quota"
          description="Available space reported by the WebView / browser engine"
          value={formatBytes(quotaBytes)}
          monoValue
        />
      </SettingsSection>

      <SettingsSection title="Stored Field Records">
        <SettingsInfoRow
          label="Sessions"
          description="Total local session records"
          value={String(sessionCount)}
          monoValue
        />
        <SettingsInfoRow
          label="GPS route points"
          description="Recorded location telemetry samples"
          value={String(gpsSampleCount)}
          monoValue
        />
        <SettingsInfoRow
          label="Pins & observations"
          description="Waypoints, observations, and P.U. quick captures"
          value={String(pinCount)}
          monoValue
        />
        <SettingsInfoRow
          label="Network measurements"
          description="Cellular and Wi-Fi telemetry records"
          value={String(networkMeasurementCount)}
          monoValue
        />
        <SettingsInfoRow
          label="Unsynchronized records"
          description="Protected from automatic deletion"
          value={String(unsyncedCount)}
          monoValue
        />
        <SettingsInfoRow
          label="Synchronized records"
          description="Confirmed as synced by a remote backend"
          value={String(syncedCount)}
          monoValue
        />
      </SettingsSection>

      <SettingsSection title="Retention Safeguard">
        <SettingsExpandableRow
          label="Data retention policy"
          summary="Local records remain safe until explicitly synced"
        >
          <p>
            FIELD-I stores all sessions, routes, pins, photos, and network
            samples locally in IndexedDB. Retention safeguards block automatic
            or accidental deletion of any unsynchronized record.
          </p>
        </SettingsExpandableRow>
      </SettingsSection>
    </>
  );
}
