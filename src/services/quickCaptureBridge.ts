import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface OverlayPermissionResult {
  granted: boolean;
}

export interface OverlayStateResult {
  isRunning: boolean;
  permissionGranted: boolean;
  enabledSessionIds: string[];
  x: number;
  y: number;
}

export interface ContactPickResult {
  cancelled: boolean;
  name?: string;
  phone?: string;
}

export interface InAppPhotoCaptureResult {
  cancelled: boolean;
  permissionDenied?: boolean;
  mimeType?: string;
  byteSize?: number;
  capturedAt?: number;
  nativePath?: string | null;
  dataUrl?: string;
}

export interface PendingBackgroundCapture {
  id: string;
  sessionId: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  createdAt: number;
  note?: string;
  contact?: {
    name?: string;
    phone?: string;
    details?: string;
    source?: 'manual' | 'device-picker';
  };
  photoPath?: string;
  photoMimeType?: string;
  photoByteSize?: number;
  photoCapturedAt?: number;
  photoDataUrl?: string;
  potentialUsers?: number;
  puObservationId?: string;
}

interface FieldIQuickCapturePluginContract {
  checkOverlayPermission(): Promise<OverlayPermissionResult>;
  requestOverlayPermission(): Promise<OverlayPermissionResult>;
  setOverlaySessions(options: {
    sessionIds: string[];
    sessionLabels?: Record<string, string>;
    theme?: 'dark' | 'light';
  }): Promise<{ isRunning: boolean; permissionGranted: boolean }>;
  setOverlayTheme(options: { theme: 'dark' | 'light' }): Promise<{
    theme: string;
  }>;
  getOverlayState(): Promise<OverlayStateResult>;
  pickContact(): Promise<ContactPickResult>;
  captureInAppPhoto(): Promise<InAppPhotoCaptureResult>;
  drainPendingCaptures(): Promise<{ items: PendingBackgroundCapture[] }>;
  ackPendingCaptures(options: {
    ids: string[];
  }): Promise<{ acknowledgedCount: number }>;
  addListener(
    eventName: 'onQuickCaptureRequested',
    listenerFunc: (payload: { sessionId: string | null }) => void,
  ): Promise<PluginListenerHandle>;
}

const FieldIQuickCapture =
  registerPlugin<FieldIQuickCapturePluginContract>('FieldIQuickCapture');

export function isNativeAndroidQuickCaptureSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export { FieldIQuickCapture };
