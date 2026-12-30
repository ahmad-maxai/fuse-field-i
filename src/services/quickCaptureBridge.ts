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

interface FieldIQuickCapturePluginContract {
  checkOverlayPermission(): Promise<OverlayPermissionResult>;
  requestOverlayPermission(): Promise<OverlayPermissionResult>;
  setOverlaySessions(options: {
    sessionIds: string[];
  }): Promise<{ isRunning: boolean; permissionGranted: boolean }>;
  getOverlayState(): Promise<OverlayStateResult>;
  pickContact(): Promise<ContactPickResult>;
  captureInAppPhoto(): Promise<InAppPhotoCaptureResult>;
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
