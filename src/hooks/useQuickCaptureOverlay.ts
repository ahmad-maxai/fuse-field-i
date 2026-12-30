import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PluginListenerHandle } from '@capacitor/core';
import {
  FieldIQuickCapture,
  isNativeAndroidQuickCaptureSupported,
} from '../services/quickCaptureBridge';
import type { SessionRecord } from '../services/sessionLifecycle';
import type { UiTheme } from '../theme/tokens';

const OVERLAY_SESSIONS_KEY = 'fieldi-quick-capture-overlay-sessions-v1';

function readStoredOverlayIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OVERLAY_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

function writeStoredOverlayIds(ids: readonly string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OVERLAY_SESSIONS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage errors
  }
}

export interface UseQuickCaptureOverlayOptions {
  sessions: readonly SessionRecord[];
  sessionsLoaded: boolean;
  theme?: UiTheme;
  onQuickCaptureRequested: (sessionId: string | null) => void;
}

export interface UseQuickCaptureOverlayResult {
  nativeOverlaySupported: boolean;
  overlayPermissionGranted: boolean;
  enabledSessionIds: readonly string[];
  activeEnabledSessionIds: readonly string[];
  isSessionOverlayEnabled: (sessionId: string) => boolean;
  toggleSessionOverlay: (
    sessionId: string,
    enabled: boolean,
  ) => Promise<{ ok: boolean; needsPermission?: boolean }>;
  requestOverlayPermission: () => Promise<boolean>;
  refreshPermission: () => Promise<boolean>;
}

export function useQuickCaptureOverlay({
  sessions,
  sessionsLoaded,
  theme = 'dark',
  onQuickCaptureRequested,
}: UseQuickCaptureOverlayOptions): UseQuickCaptureOverlayResult {
  const nativeSupported = isNativeAndroidQuickCaptureSupported();
  const [enabledIds, setEnabledIds] = useState<string[]>(readStoredOverlayIds);
  const [permissionGranted, setPermissionGranted] = useState<boolean>(
    !nativeSupported,
  );
  const onRequestedRef = useRef(onQuickCaptureRequested);
  onRequestedRef.current = onQuickCaptureRequested;
  const themeRef = useRef<UiTheme>(theme);
  themeRef.current = theme;
  const lastSyncedSignatureRef = useRef<string | null>(null);
  const lastSyncedThemeRef = useRef<UiTheme | null>(null);

  const activeSessionIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const session of sessions) {
      if (session.status === 'active') {
        set.add(session.id);
      }
    }
    return set;
  }, [sessions]);

  const activeEnabledSessionIds = useMemo(
    () => enabledIds.filter((id) => activeSessionIdSet.has(id)),
    [activeSessionIdSet, enabledIds],
  );

  // Sync enabled list when sessions end or pause (never removes other enabled active sessions!)
  useEffect(() => {
    if (!sessionsLoaded) return;
    setEnabledIds((prev) => {
      const pruned = prev.filter((id) => activeSessionIdSet.has(id));
      if (pruned.length === prev.length) return prev;
      writeStoredOverlayIds(pruned);
      return pruned;
    });
  }, [activeSessionIdSet, sessionsLoaded]);

  const activeOverlaySyncPayload = useMemo(() => {
    const enabledSet = new Set(activeEnabledSessionIds);
    const labels: Record<string, string> = {};
    const signatureParts: string[] = [];
    for (const session of sessions) {
      if (enabledSet.has(session.id)) {
        labels[session.id] = session.title;
        signatureParts.push(`${session.id}:${session.title}`);
      }
    }
    signatureParts.sort();
    return {
      sessionIds: activeEnabledSessionIds,
      sessionLabels: labels,
      signature: signatureParts.join('|'),
    };
  }, [activeEnabledSessionIds, sessions]);

  // Keep native Android foreground overlay service synced ONLY when enabled session IDs/titles change
  // (avoids redundant Capacitor calls & foreground service churn on routine GPS ticks).
  useEffect(() => {
    if (!nativeSupported || !sessionsLoaded) return;
    if (lastSyncedSignatureRef.current === activeOverlaySyncPayload.signature) {
      return;
    }
    lastSyncedSignatureRef.current = activeOverlaySyncPayload.signature;
    const currentTheme = themeRef.current;
    lastSyncedThemeRef.current = currentTheme;
    void FieldIQuickCapture.setOverlaySessions({
      sessionIds: activeOverlaySyncPayload.sessionIds,
      sessionLabels: activeOverlaySyncPayload.sessionLabels,
      theme: currentTheme,
    })
      .then((res) => {
        setPermissionGranted(res.permissionGranted);
      })
      .catch(() => {
        lastSyncedSignatureRef.current = null;
      });
  }, [activeOverlaySyncPayload, nativeSupported, sessionsLoaded]);

  // Synchronize active FIELD-I theme onto the native floating overlay in-place (zero service restart).
  useEffect(() => {
    if (!nativeSupported) return;
    if (lastSyncedThemeRef.current === theme) return;
    lastSyncedThemeRef.current = theme;
    void FieldIQuickCapture.setOverlayTheme({ theme }).catch(() => {
      lastSyncedThemeRef.current = null;
    });
  }, [nativeSupported, theme]);

  // Check permission & subscribe to native overlay tap events
  useEffect(() => {
    if (!nativeSupported) return;
    let handle: PluginListenerHandle | null = null;
    let active = true;

    async function setup() {
      try {
        const perm = await FieldIQuickCapture.checkOverlayPermission();
        if (active) setPermissionGranted(perm.granted);
        handle = await FieldIQuickCapture.addListener(
          'onQuickCaptureRequested',
          (payload) => {
            onRequestedRef.current(payload.sessionId ?? null);
          },
        );
      } catch {
        // Ignore unavailable native bridge safely
      }
    }

    void setup();

    function handleVisible() {
      if (document.visibilityState === 'visible') {
        void FieldIQuickCapture.checkOverlayPermission()
          .then((res) => {
            if (active) setPermissionGranted(res.granted);
          })
          .catch(() => {});
      }
    }

    document.addEventListener('visibilitychange', handleVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisible);
      if (handle) void handle.remove();
    };
  }, [nativeSupported]);

  const refreshPermission = useCallback(async (): Promise<boolean> => {
    if (!nativeSupported) return true;
    try {
      const res = await FieldIQuickCapture.checkOverlayPermission();
      setPermissionGranted(res.granted);
      return res.granted;
    } catch {
      return false;
    }
  }, [nativeSupported]);

  const requestOverlayPermission = useCallback(async (): Promise<boolean> => {
    if (!nativeSupported) return true;
    try {
      const res = await FieldIQuickCapture.requestOverlayPermission();
      setPermissionGranted(res.granted);
      return res.granted;
    } catch {
      return false;
    }
  }, [nativeSupported]);

  const toggleSessionOverlay = useCallback(
    async (
      sessionId: string,
      enabled: boolean,
    ): Promise<{ ok: boolean; needsPermission?: boolean }> => {
      if (!enabled) {
        setEnabledIds((prev) => {
          const next = prev.filter((id) => id !== sessionId);
          writeStoredOverlayIds(next);
          return next;
        });
        return { ok: true };
      }

      if (nativeSupported) {
        const granted = await refreshPermission();
        if (!granted) {
          return { ok: false, needsPermission: true };
        }
      }

      setEnabledIds((prev) => {
        if (prev.includes(sessionId)) return prev;
        const next = [...prev, sessionId];
        writeStoredOverlayIds(next);
        return next;
      });
      return { ok: true };
    },
    [nativeSupported, refreshPermission],
  );

  const isSessionOverlayEnabled = useCallback(
    (sessionId: string) => activeEnabledSessionIds.includes(sessionId),
    [activeEnabledSessionIds],
  );

  return {
    nativeOverlaySupported: nativeSupported,
    overlayPermissionGranted: permissionGranted,
    enabledSessionIds: enabledIds,
    activeEnabledSessionIds,
    isSessionOverlayEnabled,
    toggleSessionOverlay,
    requestOverlayPermission,
    refreshPermission,
  };
}
