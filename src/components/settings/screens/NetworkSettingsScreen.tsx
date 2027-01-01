import { useState } from 'react';
import type { NetworkMonitorState } from '../../../hooks/useNetworkMonitoring';
import type { NativeNetworkPermissions } from '../../../services/nativeRecordingBridge';
import {
  formatConnectivityStateLabel,
  formatNetworkOperatorLabel,
  formatNetworkSignalSummary,
  formatNetworkTypeLabel,
  type NetworkMeasurementRecord,
  type NetworkMonitorPreferences,
} from '../../../services/networkMonitoring';
import { formatSessionTimeOnly } from '../../../services/sessionLifecycle';
import {
  SettingsActionRow,
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
  SettingsToggleRow,
} from '../shared';

export interface NetworkSettingsScreenProps {
  monitorState: NetworkMonitorState;
  monitorError: string | null;
  latestSnapshot: NetworkMeasurementRecord | null;
  totalCount: number;
  totalLocatedCount: number;
  totalUnlocatedCount: number;
  preferences: NetworkMonitorPreferences;
  nativeSupported: boolean;
  permissions: NativeNetworkPermissions | null;
  onUpdatePreferences: (patch: Partial<NetworkMonitorPreferences>) => void;
  onRequestPermissions: () => Promise<NativeNetworkPermissions | null>;
  onRefreshSnapshot: () => Promise<void>;
}

function formatMonitorStateLabel(state: NetworkMonitorState): string {
  switch (state) {
    case 'monitoring':
      return 'Monitoring';
    case 'permission-denied':
      return 'Permission denied';
    case 'error':
      return 'Error';
    default:
      return 'Idle';
  }
}

export function NetworkSettingsScreen({
  monitorState,
  monitorError,
  latestSnapshot,
  totalCount,
  totalLocatedCount,
  totalUnlocatedCount,
  preferences,
  nativeSupported,
  permissions,
  onUpdatePreferences,
  onRequestPermissions,
  onRefreshSnapshot,
}: NetworkSettingsScreenProps) {
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const countDescription =
    totalUnlocatedCount > 0
      ? `${totalLocatedCount} with GPS · ${totalUnlocatedCount} without GPS`
      : totalCount > 0
        ? `${totalLocatedCount} with GPS coordinates`
        : 'No measurements stored yet';

  const permissionSummary = !nativeSupported
    ? 'Browser preview only (no native radio access)'
    : permissions
      ? [
          permissions.networkState === 'granted' ? 'Network ✓' : 'Network ✕',
          permissions.wifiState === 'granted' ? 'Wi-Fi ✓' : 'Wi-Fi ✕',
          permissions.phoneState === 'granted' ? 'Phone ✓' : 'Phone ✕',
          permissions.fineLocation === 'granted' ? 'Location ✓' : 'Location ✕',
        ].join(' · ')
      : 'Checking Android permissions…';

  async function handleRefresh() {
    setActionFeedback('Refreshing…');
    await onRefreshSnapshot();
    setActionFeedback('Snapshot updated');
  }

  async function handleRequestPermissions() {
    const next = await onRequestPermissions();
    if (!next) {
      setActionFeedback('Native permission prompt unavailable in this environment');
      return;
    }
    const allGranted =
      next.phoneState === 'granted' && next.fineLocation === 'granted';
    setActionFeedback(
      allGranted
        ? 'Permissions granted'
        : 'Some optional radio permissions remain denied',
    );
  }

  return (
    <>
      {!nativeSupported ? (
        <SettingsPrototypeNote>
          Browser preview uses navigator online/connection events only. Cellular
          dBm, RSRP/RSRQ/RSSNR, cell identity, Wi-Fi RSSI, and locked-screen
          monitoring require the native Android app.
        </SettingsPrototypeNote>
      ) : null}

      {monitorError ? (
        <SettingsPrototypeNote>
          Monitoring notice: {monitorError}
        </SettingsPrototypeNote>
      ) : null}

      <SettingsSection title="Monitoring Status">
        <SettingsInfoRow
          label="Monitoring state"
          description="Shared collector runs continuously while any session is active"
          value={formatMonitorStateLabel(monitorState)}
        />
        <SettingsInfoRow
          label="Active network type"
          value={
            latestSnapshot ? formatNetworkTypeLabel(latestSnapshot) : 'Unavailable'
          }
        />
        <SettingsInfoRow
          label="Network operator"
          description="Displays Unverified when Android cannot verify the carrier"
          value={formatNetworkOperatorLabel(latestSnapshot?.operatorName)}
        />
        <SettingsInfoRow
          label="Signal strength"
          value={
            latestSnapshot
              ? formatNetworkSignalSummary(latestSnapshot)
              : 'Unavailable'
          }
          monoValue
        />
        <SettingsInfoRow
          label="Connectivity state"
          value={formatConnectivityStateLabel(latestSnapshot)}
        />
        <SettingsInfoRow
          label="Last measurement"
          value={
            latestSnapshot
              ? formatSessionTimeOnly(latestSnapshot.timestamp)
              : 'None'
          }
          monoValue
        />
        <SettingsInfoRow
          label="Stored measurements"
          description={countDescription}
          value={String(totalCount)}
          monoValue
        />
        <SettingsActionRow
          label="Refresh live snapshot"
          description="Read current network state without fabricating missing fields"
          actionLabel="Refresh"
          feedback={actionFeedback}
          onAction={() => {
            void handleRefresh();
          }}
        />
      </SettingsSection>

      <SettingsSection title="Collection Preferences">
        <SettingsToggleRow
          label="Network signal information"
          description="Collect cellular/Wi-Fi signal measurements where supported"
          checked={preferences.includeSignalInfo}
          onChange={(next) =>
            onUpdatePreferences({ includeSignalInfo: next })
          }
        />
        <SettingsToggleRow
          label="Network connectivity information"
          description="Record online/offline, validation, and transport transitions"
          checked={preferences.includeConnectivityInfo}
          onChange={(next) =>
            onUpdatePreferences({ includeConnectivityInfo: next })
          }
        />
      </SettingsSection>

      <SettingsSection title="Permissions & Android Limitations">
        {nativeSupported ? (
          <SettingsActionRow
            label="Android network & radio permissions"
            description={permissionSummary}
            actionLabel="Request"
            onAction={() => {
              void handleRequestPermissions();
            }}
          />
        ) : (
          <SettingsInfoRow
            label="Android network & radio permissions"
            description={permissionSummary}
            value="Web"
          />
        )}
        <SettingsExpandableRow
          label="Android version limitations & privacy"
          summary="API 24–36 behavior and fields intentionally excluded"
        >
          <p>
            FIELD-I uses Android&apos;s supported ConnectivityManager,
            TelephonyManager/TelephonyCallback (API 31+) or PhoneStateListener
            (API 24–30), and WifiManager APIs inside the existing foreground
            location service.
          </p>
          <p className="mt-2">
            Cell identity fields (Cell ID, TAC, PCI) require granted fine
            location permission and may be restricted by OS power or carrier
            policies. Values that Android does not provide are stored as
            unavailable rather than zero.
          </p>
          <p className="mt-2">
            Privacy: Wi-Fi SSID, BSSID, MAC addresses, IMEI/IMSI, phone numbers,
            and network credentials are never read or stored. Records stay
            locally in IndexedDB until an explicit future sync workflow.
          </p>
        </SettingsExpandableRow>
      </SettingsSection>
    </>
  );
}
