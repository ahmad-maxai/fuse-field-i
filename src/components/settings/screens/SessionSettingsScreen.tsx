import { useState } from 'react';
import {
  SettingsActionRow,
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsSection,
} from '../shared';

export interface SessionSettingsScreenProps {
  totalSessions: number;
  activeCount: number;
  pausedCount: number;
  draftCount: number;
  interruptedCount: number;
  totalGpsSampleCount: number;
  totalNetworkCount: number;
  overlaySupported: boolean;
  overlayPermissionGranted: boolean;
  onRequestOverlayPermission: () => Promise<void>;
  onOpenAppSettings: () => Promise<void>;
}

export function SessionSettingsScreen({
  totalSessions,
  activeCount,
  pausedCount,
  draftCount,
  interruptedCount,
  totalGpsSampleCount,
  totalNetworkCount,
  overlaySupported,
  overlayPermissionGranted,
  onRequestOverlayPermission,
  onOpenAppSettings,
}: SessionSettingsScreenProps) {
  const [overlayFeedback, setOverlayFeedback] = useState<string | null>(null);

  const completedCount = Math.max(
    0,
    totalSessions - activeCount - pausedCount - draftCount - interruptedCount,
  );

  return (
    <>
      <SettingsSection title="Live Session Counts">
        <SettingsInfoRow
          label="Total local sessions"
          description="All sessions currently stored on this device"
          value={String(totalSessions)}
          monoValue
        />
        <SettingsInfoRow
          label="Active sessions"
          description="Independent sessions recording concurrently"
          value={String(activeCount)}
          monoValue
        />
        <SettingsInfoRow
          label="Paused / Draft / Interrupted"
          description={`${pausedCount} paused · ${draftCount} draft · ${interruptedCount} interrupted`}
          value={String(pausedCount + draftCount + interruptedCount)}
          monoValue
        />
        <SettingsInfoRow
          label="Completed sessions"
          value={String(completedCount)}
          monoValue
        />
      </SettingsSection>

      <SettingsSection title="Recording Behaviour & Data">
        <SettingsInfoRow
          label="Simultaneous sessions"
          description="Multiple independent sessions can record without merging routes"
          value="Enabled"
        />
        <SettingsInfoRow
          label="Recorded telemetry"
          description={`${totalGpsSampleCount} GPS points · ${totalNetworkCount} network samples`}
          value={String(totalGpsSampleCount + totalNetworkCount)}
          monoValue
        />
        <SettingsExpandableRow
          label="Foreground continuity & recovery"
          summary="How active sessions behave across restarts"
        >
          <p>
            Active sessions continue logging via the Android foreground service
            when supported. If the OS terminates a recording unexpectedly, the
            session is marked interrupted on relaunch so recorded segments are
            never silently dropped.
          </p>
        </SettingsExpandableRow>
      </SettingsSection>

      <SettingsSection title="Quick Capture Overlay">
        <SettingsInfoRow
          label="Floating Quick Capture permission"
          description={
            overlaySupported
              ? 'Allows launching Quick Capture over other apps during active sessions'
              : 'Requires the native Android app'
          }
          value={
            !overlaySupported
              ? 'Web preview'
              : overlayPermissionGranted
                ? 'Granted'
                : 'Not granted'
          }
        />
        {overlaySupported ? (
          <SettingsActionRow
            label="Manage overlay permission"
            description="Open system prompt to allow drawing Quick Capture over other apps"
            actionLabel={overlayPermissionGranted ? 'Settings' : 'Allow'}
            feedback={overlayFeedback}
            onAction={() => {
              const run = overlayPermissionGranted
                ? onOpenAppSettings
                : onRequestOverlayPermission;
              void run().then(() => {
                setOverlayFeedback('Permission screen opened');
              });
            }}
          />
        ) : null}
      </SettingsSection>
    </>
  );
}
