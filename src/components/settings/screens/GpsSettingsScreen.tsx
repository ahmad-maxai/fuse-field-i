import { useState } from 'react';
import type {
  DeviceLocationFix,
  LocationServiceStatus,
} from '../../../services/locationService';
import type { NativePermissionValue } from '../../../services/nativeRecordingBridge';
import {
  SettingsActionRow,
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
} from '../shared';

export interface GpsSettingsScreenProps {
  backgroundSupported: boolean;
  backgroundPermission: NativePermissionValue;
  locationStatus: LocationServiceStatus;
  deviceLocation: DeviceLocationFix | null;
  recordingSessionCount: number;
  totalGpsSampleCount: number;
  onRetryLocation: () => Promise<void>;
  onOpenAppSettings: () => Promise<void>;
}

function formatLocationStatus(status: LocationServiceStatus): string {
  switch (status) {
    case 'ready':
      return 'Fix acquired';
    case 'acquiring':
      return 'Locating…';
    case 'checking-permission':
      return 'Checking access';
    case 'permission-denied':
    case 'permission-permanently-denied':
      return 'Permission denied';
    case 'services-disabled':
      return 'GPS disabled';
    case 'error':
      return 'Unavailable';
    default:
      return 'Idle';
  }
}

function formatBackgroundPermission(
  supported: boolean,
  permission: NativePermissionValue,
): string {
  if (!supported) return 'Web preview';
  switch (permission) {
    case 'granted':
      return 'Granted';
    case 'not-required':
      return 'Not required';
    case 'denied':
      return 'Denied';
  }
}

export function GpsSettingsScreen({
  backgroundSupported,
  backgroundPermission,
  locationStatus,
  deviceLocation,
  recordingSessionCount,
  totalGpsSampleCount,
  onRetryLocation,
  onOpenAppSettings,
}: GpsSettingsScreenProps) {
  const [feedback, setFeedback] = useState<string | null>(null);

  const accuracyLabel =
    deviceLocation?.accuracyMeters != null &&
    Number.isFinite(deviceLocation.accuracyMeters)
      ? `±${Math.round(deviceLocation.accuracyMeters)} m`
      : 'Unavailable';

  return (
    <>
      {!backgroundSupported ? (
        <SettingsPrototypeNote>
          Browser preview uses standard geolocation APIs. Continuous locked-screen
          foreground tracking and sensor-fused GNSS capture run on the native
          Android app.
        </SettingsPrototypeNote>
      ) : null}

      <SettingsSection title="Live GPS Status">
        <SettingsInfoRow
          label="Location fix status"
          description="Current foreground GNSS / browser geolocation state"
          value={formatLocationStatus(locationStatus)}
        />
        <SettingsInfoRow
          label="Current accuracy"
          description="Estimated horizontal accuracy of the latest fix"
          value={accuracyLabel}
          monoValue
        />
        <SettingsInfoRow
          label="Active recording sessions"
          description="GPS tracking runs automatically for every active session"
          value={String(recordingSessionCount)}
          monoValue
        />
        <SettingsInfoRow
          label="Stored GPS samples"
          description="Filtered route points retained locally on this device"
          value={String(totalGpsSampleCount)}
          monoValue
        />
        <SettingsActionRow
          label="Refresh GPS fix"
          description="Request an updated device location fix right now"
          actionLabel="Retry GPS"
          feedback={feedback}
          onAction={() => {
            setFeedback('Requesting GPS fix…');
            void onRetryLocation().then(() => {
              setFeedback('Location check completed');
            });
          }}
        />
      </SettingsSection>

      <SettingsSection title="Permissions & Precision Engine">
        <SettingsInfoRow
          label="Background location permission"
          description="Required on Android for uninterrupted recording while locked"
          value={formatBackgroundPermission(
            backgroundSupported,
            backgroundPermission,
          )}
        />
        {backgroundSupported ? (
          <SettingsActionRow
            label="Android location settings"
            description="Manage foreground and background location access in system settings"
            actionLabel="Open"
            onAction={() => {
              void onOpenAppSettings();
            }}
          />
        ) : null}
        <SettingsExpandableRow
          label="Precision filtering & sensor fusion"
          summary="How stationary drift and false jumps are reduced"
        >
          <p>
            FIELD-I applies accuracy gating, speed/jump validation, and
            timestamp-aligned accelerometer and gyroscope motion checks so
            stationary drift and GPS spikes do not corrupt recorded routes while
            preserving legitimate vehicle and walking movement.
          </p>
        </SettingsExpandableRow>
      </SettingsSection>
    </>
  );
}
