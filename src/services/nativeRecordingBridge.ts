import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type NativePermissionValue = 'granted' | 'denied' | 'not-required';

export interface NativeRecordingPermissions {
  foreground: 'granted' | 'denied';
  background: NativePermissionValue;
  notifications: NativePermissionValue;
  gpsEnabled: boolean;
}

export interface NativeGpsSamplePayload {
  seq?: number;
  sessionId: string;
  segmentIndex: number;
  latitude: number;
  longitude: number;
  timestamp: number;
  accuracyMeters: number | null;
  altitudeMeters: number | null;
  speedMps: number | null;
  headingDegrees: number | null;
  source: 'native-fg-service';
}

export interface NativeRecordingStatusPayload {
  status:
    | 'stopped'
    | 'running'
    | 'gps-disabled'
    | 'permission-revoked'
    | 'interrupted-by-system'
    | 'error';
  message: string | null;
  interrupted: boolean;
}

export interface NativeServiceState {
  isRunning: boolean;
  activeSessionIds: string[];
  status: NativeRecordingStatusPayload['status'];
  lastError: string | null;
  lastFixTimestamp: number;
  bufferedCount: number;
  interruptedOnRestart: boolean;
  backgroundPermission: NativePermissionValue;
  gpsEnabled: boolean;
}

export interface StartNativeRecordingResult {
  started: boolean;
  reason?: 'permission-required' | 'gps-unavailable';
  backgroundPermission?: NativePermissionValue;
}

interface FieldIRecordingPluginContract {
  checkRecordingPermissions(): Promise<NativeRecordingPermissions>;
  requestRecordingPermissions(): Promise<NativeRecordingPermissions>;
  openAppSettings(): Promise<void>;
  startSessionRecording(options: {
    sessionId: string;
    segmentIndex: number;
  }): Promise<StartNativeRecordingResult>;
  stopSessionRecording(options: {
    sessionId: string;
  }): Promise<{ stopped: boolean; remainingActiveCount: number }>;
  drainBufferedSamples(): Promise<{
    samples: NativeGpsSamplePayload[];
    maxSequence: number;
  }>;
  acknowledgeDrainedSamples(options: {
    maxSequence: number;
  }): Promise<{ removed: number }>;
  getServiceState(): Promise<NativeServiceState>;
  addListener(
    eventName: 'onGpsSample',
    listenerFunc: (sample: NativeGpsSamplePayload) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'onRecordingStatusChange',
    listenerFunc: (payload: NativeRecordingStatusPayload) => void,
  ): Promise<PluginListenerHandle>;
}

const FieldIRecording =
  registerPlugin<FieldIRecordingPluginContract>('FieldIRecording');

export function isNativeAndroidRecordingSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export { FieldIRecording };
