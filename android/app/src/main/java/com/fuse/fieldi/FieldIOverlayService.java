package com.fuse.fieldi;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.PorterDuff;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/**
 * Native Android foreground service displaying a compact, draggable circular
 * FIELD-I Quick Capture button over other applications when enabled for one
 * or more active field sessions.
 *
 * Performance & theme guarantees:
 * - Theme updates mutate the existing drawable/icon in-place (zero service restart or window recreation).
 * - Screen bounds and margins are cached outside the touch MOVE loop.
 * - Press feedback uses hardware-accelerated scaleX/scaleY rather than offscreen alpha passes.
 * - Mirrors FIELD-I's exact design tokens (dark & light) from src/theme/tokens.ts.
 */
public class FieldIOverlayService extends Service {
    static final String ACTION_UPDATE_SESSIONS = "com.fuse.fieldi.ACTION_OVERLAY_UPDATE_SESSIONS";
    static final String ACTION_HIDE_OVERLAY = "com.fuse.fieldi.ACTION_OVERLAY_HIDE";
    static final String EXTRA_SESSION_IDS = "sessionIds";
    static final String EXTRA_SESSION_LABELS = "sessionLabels";
    static final String EXTRA_OVERLAY_THEME = "overlayTheme";
    static final String EXTRA_OPEN_QUICK_CAPTURE = "com.fuse.fieldi.EXTRA_OPEN_QUICK_CAPTURE";
    static final String EXTRA_TARGET_SESSION_ID = "com.fuse.fieldi.EXTRA_TARGET_SESSION_ID";

    private static final String PREFS_NAME = "fieldi_overlay_prefs";
    private static final String KEY_POS_X = "overlay_pos_x";
    private static final String KEY_POS_Y = "overlay_pos_y";
    private static final String KEY_ENABLED_SESSIONS = "overlay_enabled_sessions";
    private static final String KEY_OVERLAY_THEME = "overlay_theme";
    private static final String CHANNEL_ID = "fieldi_quick_capture";
    private static final int NOTIFICATION_ID = 4202;

    // Exact FIELD-I theme tokens (matching src/theme/tokens.ts & src/index.css)
    static final String THEME_DARK = "dark";
    static final String THEME_LIGHT = "light";

    private static volatile boolean serviceRunning = false;
    private static volatile FieldIOverlayService activeInstance = null;
    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());

    private WindowManager windowManager;
    private View overlayView;
    private GradientDrawable overlayCircle;
    private ImageView overlayIcon;
    private WindowManager.LayoutParams layoutParams;
    private final Set<String> enabledSessionIds = new HashSet<>();
    private String activeTheme = THEME_DARK;

    // Cached screen metrics (refreshed on show, config change, and ACTION_DOWN — never inside MOVE)
    private int cachedScreenWidth;
    private int cachedScreenHeight;
    private int cachedSizePx;
    private int cachedMinYPx;
    private int cachedStrokePx;
    private float cachedDensity;

    static boolean isServiceRunning() {
        return serviceRunning;
    }

    static String normalizeTheme(String raw) {
        return THEME_LIGHT.equalsIgnoreCase(raw) ? THEME_LIGHT : THEME_DARK;
    }

    static String loadTheme(Context context) {
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (prefs.contains(KEY_OVERLAY_THEME)) {
            return normalizeTheme(prefs.getString(KEY_OVERLAY_THEME, THEME_DARK));
        }
        int nightMask = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return nightMask == Configuration.UI_MODE_NIGHT_YES ? THEME_DARK : THEME_LIGHT;
    }

    static void saveTheme(Context context, String theme) {
        String normalized = normalizeTheme(theme);
        context.getApplicationContext()
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_OVERLAY_THEME, normalized)
            .apply();
    }

    /**
     * Synchronizes theme onto an already-running overlay strictly in-place:
     * zero foreground service restart, zero WindowManager add/remove flicker.
     */
    static void applyThemeUpdate(Context context, String theme) {
        String normalized = normalizeTheme(theme);
        saveTheme(context, normalized);
        FieldIOverlayService instance = activeInstance;
        if (instance != null) {
            MAIN_HANDLER.post(() -> instance.applyThemeInPlace(normalized));
        }
    }

    static Set<String> loadEnabledSessionIds(Context context) {
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        Set<String> stored = prefs.getStringSet(KEY_ENABLED_SESSIONS, Collections.emptySet());
        return stored == null ? new HashSet<>() : new HashSet<>(stored);
    }

    static void saveEnabledSessionIds(Context context, Set<String> ids) {
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putStringSet(KEY_ENABLED_SESSIONS, new HashSet<>(ids)).apply();
    }

    static int[] loadSavedPosition(Context context) {
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return new int[] {
            prefs.getInt(KEY_POS_X, -1),
            prefs.getInt(KEY_POS_Y, -1)
        };
    }

    private void savePosition(int x, int y) {
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putInt(KEY_POS_X, x)
            .putInt(KEY_POS_Y, y)
            .apply();
    }

    private void refreshDisplayMetricsCache() {
        DisplayMetrics metrics = getResources().getDisplayMetrics();
        cachedDensity = metrics.density;
        cachedScreenWidth = metrics.widthPixels;
        cachedScreenHeight = metrics.heightPixels;
        cachedSizePx = Math.round(56 * cachedDensity);
        cachedMinYPx = Math.round(24 * cachedDensity);
        cachedStrokePx = Math.max(2, Math.round(1.5f * cachedDensity));
    }

    private void applyThemeInPlace(String theme) {
        String normalized = normalizeTheme(theme);
        activeTheme = normalized;
        if (overlayCircle == null || overlayIcon == null) {
            return;
        }
        boolean isLight = THEME_LIGHT.equals(normalized);
        // Exact tokens matching CLIPMAX_LIGHT_TOKENS / CLIPMAX_DARK_TOKENS
        int bgColor = isLight ? Color.parseColor("#F5FFFFFF") : Color.parseColor("#F2303134");
        int borderColor = isLight ? Color.parseColor("#29202124") : Color.parseColor("#38FFFFFF");
        int iconColor = isLight ? Color.parseColor("#202124") : Color.parseColor("#E8EAED");

        overlayCircle.setColor(bgColor);
        overlayCircle.setStroke(cachedStrokePx, borderColor);
        overlayIcon.setColorFilter(iconColor, PorterDuff.Mode.SRC_IN);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        activeInstance = this;
        windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        ensureNotificationChannel();
        enabledSessionIds.addAll(loadEnabledSessionIds(this));
        activeTheme = loadTheme(this);
        refreshDisplayMetricsCache();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        refreshDisplayMetricsCache();
        if (overlayView != null && layoutParams != null && windowManager != null) {
            int boundX = Math.max(0, cachedScreenWidth - cachedSizePx);
            int boundY = Math.max(cachedMinYPx, cachedScreenHeight - cachedSizePx - cachedMinYPx);
            layoutParams.x = Math.max(0, Math.min(layoutParams.x, boundX));
            layoutParams.y = Math.max(cachedMinYPx, Math.min(layoutParams.y, boundY));
            try {
                windowManager.updateViewLayout(overlayView, layoutParams);
            } catch (IllegalArgumentException ignored) {
            }
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String action = intent.getAction();
            if (ACTION_HIDE_OVERLAY.equals(action)) {
                enabledSessionIds.clear();
                saveEnabledSessionIds(this, enabledSessionIds);
                stopOverlayGracefully();
                return START_NOT_STICKY;
            }
            if (ACTION_UPDATE_SESSIONS.equals(action)) {
                String[] incoming = intent.getStringArrayExtra(EXTRA_SESSION_IDS);
                enabledSessionIds.clear();
                if (incoming != null) {
                    Collections.addAll(enabledSessionIds, incoming);
                }
                saveEnabledSessionIds(this, enabledSessionIds);
                String labelsJson = intent.getStringExtra(EXTRA_SESSION_LABELS);
                if (labelsJson != null) {
                    FieldIQuickCaptureStore.saveSessionLabels(this, labelsJson);
                }
                String themeExtra = intent.getStringExtra(EXTRA_OVERLAY_THEME);
                if (themeExtra != null) {
                    String normalized = normalizeTheme(themeExtra);
                    saveTheme(this, normalized);
                    applyThemeInPlace(normalized);
                }
            }
        }

        if (enabledSessionIds.isEmpty()) {
            stopOverlayGracefully();
            return START_NOT_STICKY;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            stopOverlayGracefully();
            return START_NOT_STICKY;
        }

        try {
            Notification notification = buildNotification();
            if (!serviceRunning) {
                int fgType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE
                    ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                    : 0;
                ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgType);
                serviceRunning = true;
            } else {
                NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (manager != null) {
                    manager.notify(NOTIFICATION_ID, notification);
                }
            }
            showOverlayButton();
        } catch (Exception ex) {
            stopOverlayGracefully();
            return START_NOT_STICKY;
        }

        return START_NOT_STICKY;
    }

    private void showOverlayButton() {
        if (overlayView != null || windowManager == null) {
            return;
        }

        refreshDisplayMetricsCache();
        int marginPx = Math.round(12 * cachedDensity);
        int maxX = Math.max(marginPx, cachedScreenWidth - cachedSizePx - marginPx);
        int maxY = Math.max(marginPx * 4, cachedScreenHeight - cachedSizePx - marginPx * 4);

        int[] saved = loadSavedPosition(this);
        int initialX = saved[0] >= 0 ? Math.max(0, Math.min(saved[0], maxX)) : maxX;
        int initialY = saved[1] >= 0 ? Math.max(marginPx * 2, Math.min(saved[1], maxY)) : Math.round(cachedScreenHeight * 0.48f);

        int windowType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        layoutParams = new WindowManager.LayoutParams(
            cachedSizePx,
            cachedSizePx,
            windowType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        );
        layoutParams.gravity = Gravity.TOP | Gravity.START;
        layoutParams.x = initialX;
        layoutParams.y = initialY;

        FrameLayout container = new FrameLayout(this);
        container.setContentDescription("Open FIELD-I Quick Capture");

        overlayCircle = new GradientDrawable();
        overlayCircle.setShape(GradientDrawable.OVAL);
        container.setBackground(overlayCircle);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            container.setElevation(6 * cachedDensity);
        }

        overlayIcon = new ImageView(this);
        overlayIcon.setImageResource(R.drawable.ic_stat_quick_capture);
        int iconSize = Math.round(26 * cachedDensity);
        FrameLayout.LayoutParams iconParams = new FrameLayout.LayoutParams(iconSize, iconSize, Gravity.CENTER);
        container.addView(overlayIcon, iconParams);

        // Apply exact active theme BEFORE attaching view so wrong-theme flash never occurs
        applyThemeInPlace(activeTheme);

        container.setOnTouchListener(new View.OnTouchListener() {
            private int startX;
            private int startY;
            private float touchX;
            private float touchY;
            private int boundX;
            private int boundY;
            private int minY;
            private boolean dragged;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        refreshDisplayMetricsCache();
                        startX = layoutParams.x;
                        startY = layoutParams.y;
                        touchX = event.getRawX();
                        touchY = event.getRawY();
                        boundX = Math.max(0, cachedScreenWidth - cachedSizePx);
                        minY = cachedMinYPx;
                        boundY = Math.max(minY, cachedScreenHeight - cachedSizePx - minY);
                        dragged = false;
                        // Fast GPU-composited scale feedback instead of offscreen alpha pass
                        v.setScaleX(0.94f);
                        v.setScaleY(0.94f);
                        return true;

                    case MotionEvent.ACTION_MOVE: {
                        int dx = Math.round(event.getRawX() - touchX);
                        int dy = Math.round(event.getRawY() - touchY);
                        if (!dragged && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
                            dragged = true;
                        }
                        int nextX = Math.max(0, Math.min(startX + dx, boundX));
                        int nextY = Math.max(minY, Math.min(startY + dy, boundY));
                        if (nextX != layoutParams.x || nextY != layoutParams.y) {
                            layoutParams.x = nextX;
                            layoutParams.y = nextY;
                            try {
                                windowManager.updateViewLayout(container, layoutParams);
                            } catch (IllegalArgumentException ignored) {
                            }
                        }
                        return true;
                    }

                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        v.setScaleX(1.0f);
                        v.setScaleY(1.0f);
                        if (dragged) {
                            savePosition(layoutParams.x, layoutParams.y);
                        } else if (event.getActionMasked() == MotionEvent.ACTION_UP) {
                            openQuickCapture();
                        }
                        return true;
                }
                return false;
            }
        });

        try {
            windowManager.addView(container, layoutParams);
            overlayView = container;
        } catch (Exception ex) {
            overlayView = null;
            overlayCircle = null;
            overlayIcon = null;
            stopOverlayGracefully();
        }
    }

    private void openQuickCapture() {
        Intent launch = new Intent(this, FieldIQuickCaptureActivity.class);
        launch.setFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS
                | Intent.FLAG_ACTIVITY_NO_ANIMATION
        );
        if (enabledSessionIds.size() == 1) {
            launch.putExtra(EXTRA_TARGET_SESSION_ID, enabledSessionIds.iterator().next());
        }
        startActivity(launch);
    }

    private void removeOverlayView() {
        if (overlayView != null && windowManager != null) {
            try {
                windowManager.removeView(overlayView);
            } catch (Exception ignored) {
            }
        }
        overlayView = null;
        overlayCircle = null;
        overlayIcon = null;
    }

    private void stopOverlayGracefully() {
        removeOverlayView();
        serviceRunning = false;
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        removeOverlayView();
        serviceRunning = false;
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Quick Capture Overlay",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Keeps the draggable FIELD-I Quick Capture button active while enabled.");
            channel.setShowBadge(false);
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification() {
        Intent openIntent = new Intent(this, FieldIQuickCaptureActivity.class);
        openIntent.setFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS
                | Intent.FLAG_ACTIVITY_NO_ANIMATION
        );
        if (enabledSessionIds.size() == 1) {
            openIntent.putExtra(EXTRA_TARGET_SESSION_ID, enabledSessionIds.iterator().next());
        }
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent openPending = PendingIntent.getActivity(this, 10, openIntent, flags);

        Intent hideIntent = new Intent(this, FieldIOverlayService.class);
        hideIntent.setAction(ACTION_HIDE_OVERLAY);
        PendingIntent hidePending = PendingIntent.getService(this, 11, hideIntent, flags);

        String text = enabledSessionIds.size() <= 1
            ? "Quick Capture floating button active"
            : "Quick Capture active for " + enabledSessionIds.size() + " sessions";

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("FIELD-I Quick Capture")
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_stat_quick_capture)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(openPending)
            .addAction(0, "Hide", hidePending)
            .build();
    }
}
