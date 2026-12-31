import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type {
  GpsRouteDecision,
  GpsValidationState,
  MovementState,
  SensorSupportMode,
} from './gpsPrecisionEngine';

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
  provider?: string | null;
  elapsedRealtimeNanos?: number | null;
  validationState?: GpsValidationState;
  rejectionReason?: string | null;
  movementState?: MovementState;
  motionConfidence?: number | null;
  sensorSupport?: SensorSupportMode;
  smoothedLatitude?: number | null;
  smoothedLongitude?: number | null;
  distanceDeltaMeters?: number | null;
  impliedSpeedMps?: number | null;
  routeDecision?: GpsRouteDecision;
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
  networkMonitoring?: boolean;
  sensorSupport?: SensorSupportMode;
}

export interface NativeNetworkPermissions {
  networkState: 'granted' | 'denied';
  wifiState: 'granted' | 'denied';
  phoneState: 'granted' | 'denied';
  fineLocation: 'granted' | 'denied';
}

export interface NativeNetworkSnapshotResult {
  isMonitoring: boolean;
  bufferedCount: number;
  lastMeasurementTimestamp: number;
  snapshot: Record<string, unknown> | null;
}

export interface NativeNetworkStatusPayload {
  status: 'monitoring' | 'stopped' | 'permission-denied' | 'error';
  message: string | null;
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
  checkNetworkPermissions(): Promise<NativeNetworkPermissions>;
  requestNetworkPermissions(): Promise<NativeNetworkPermissions>;
  setNetworkMonitorPreferences(options: {
    includeSignalInfo: boolean;
    includeConnectivityInfo: boolean;
  }): Promise<{ includeSignalInfo: boolean; includeConnectivityInfo: boolean }>;
  getNetworkSnapshot(): Promise<NativeNetworkSnapshotResult>;
  drainBufferedNetworkMeasurements(): Promise<{
    items: Array<Record<string, unknown>>;
    maxSequence: number;
  }>;
  acknowledgeDrainedNetworkMeasurements(options: {
    maxSequence: number;
  }): Promise<{ removed: number }>;
  addListener(
    eventName: 'onGpsSample',
    listenerFunc: (sample: NativeGpsSamplePayload) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'onRecordingStatusChange',
    listenerFunc: (payload: NativeRecordingStatusPayload) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'onNetworkMeasurement',
    listenerFunc: (measurement: Record<string, unknown>) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'onNetworkStatusChange',
    listenerFunc: (payload: NativeNetworkStatusPayload) => void,
  ): Promise<PluginListenerHandle>;
}

const FieldIRecording =
  registerPlugin<FieldIRecordingPluginContract>('FieldIRecording');

export function isNativeAndroidRecordingSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export { FieldIRecording };
