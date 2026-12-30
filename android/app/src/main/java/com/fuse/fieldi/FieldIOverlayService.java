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
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.IBinder;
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
 */
public class FieldIOverlayService extends Service {
    static final String ACTION_UPDATE_SESSIONS = "com.fuse.fieldi.ACTION_OVERLAY_UPDATE_SESSIONS";
    static final String ACTION_HIDE_OVERLAY = "com.fuse.fieldi.ACTION_OVERLAY_HIDE";
    static final String EXTRA_SESSION_IDS = "sessionIds";
    static final String EXTRA_SESSION_LABELS = "sessionLabels";
    static final String EXTRA_OPEN_QUICK_CAPTURE = "com.fuse.fieldi.EXTRA_OPEN_QUICK_CAPTURE";
    static final String EXTRA_TARGET_SESSION_ID = "com.fuse.fieldi.EXTRA_TARGET_SESSION_ID";

    private static final String PREFS_NAME = "fieldi_overlay_prefs";
    private static final String KEY_POS_X = "overlay_pos_x";
    private static final String KEY_POS_Y = "overlay_pos_y";
    private static final String KEY_ENABLED_SESSIONS = "overlay_enabled_sessions";
    private static final String CHANNEL_ID = "fieldi_quick_capture";
    private static final int NOTIFICATION_ID = 4202;

    private static volatile boolean serviceRunning = false;

    private WindowManager windowManager;
    private View overlayView;
    private WindowManager.LayoutParams layoutParams;
    private final Set<String> enabledSessionIds = new HashSet<>();

    static boolean isServiceRunning() {
        return serviceRunning;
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

    @Override
    public void onCreate() {
        super.onCreate();
        windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        ensureNotificationChannel();
        enabledSessionIds.addAll(loadEnabledSessionIds(this));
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
            int fgType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE
                ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                : 0;
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgType);
            serviceRunning = true;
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

        DisplayMetrics metrics = getResources().getDisplayMetrics();
        int sizePx = Math.round(56 * metrics.density);
        int marginPx = Math.round(12 * metrics.density);
        int maxX = Math.max(marginPx, metrics.widthPixels - sizePx - marginPx);
        int maxY = Math.max(marginPx * 4, metrics.heightPixels - sizePx - marginPx * 4);

        int[] saved = loadSavedPosition(this);
        int initialX = saved[0] >= 0 ? Math.max(0, Math.min(saved[0], maxX)) : maxX;
        int initialY = saved[1] >= 0 ? Math.max(marginPx * 2, Math.min(saved[1], maxY)) : Math.round(metrics.heightPixels * 0.48f);

        int windowType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        layoutParams = new WindowManager.LayoutParams(
            sizePx,
            sizePx,
            windowType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        );
        layoutParams.gravity = Gravity.TOP | Gravity.START;
        layoutParams.x = initialX;
        layoutParams.y = initialY;

        // Compact circular FIELD-I charcoal button (strictly FIELD-I palette)
        FrameLayout container = new FrameLayout(this);
        container.setContentDescription("Open FIELD-I Quick Capture");

        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(Color.parseColor("#E6303134"));
        circle.setStroke(Math.max(2, Math.round(1.5f * metrics.density)), Color.parseColor("#4DE8EAED"));
        container.setBackground(circle);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            container.setElevation(8 * metrics.density);
        }

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.ic_stat_quick_capture);
        int iconSize = Math.round(26 * metrics.density);
        FrameLayout.LayoutParams iconParams = new FrameLayout.LayoutParams(iconSize, iconSize, Gravity.CENTER);
        container.addView(icon, iconParams);

        container.setOnTouchListener(new View.OnTouchListener() {
            private int startX;
            private int startY;
            private float touchX;
            private float touchY;
            private boolean dragged;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = layoutParams.x;
                        startY = layoutParams.y;
                        touchX = event.getRawX();
                        touchY = event.getRawY();
                        dragged = false;
                        v.setAlpha(0.88f);
                        return true;

                    case MotionEvent.ACTION_MOVE: {
                        int dx = Math.round(event.getRawX() - touchX);
                        int dy = Math.round(event.getRawY() - touchY);
                        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
                            dragged = true;
                        }
                        DisplayMetrics current = getResources().getDisplayMetrics();
                        int boundX = Math.max(0, current.widthPixels - sizePx);
                        int boundY = Math.max(Math.round(24 * current.density), current.heightPixels - sizePx - Math.round(24 * current.density));
                        layoutParams.x = Math.max(0, Math.min(startX + dx, boundX));
                        layoutParams.y = Math.max(Math.round(24 * current.density), Math.min(startY + dy, boundY));
                        try {
                            windowManager.updateViewLayout(container, layoutParams);
                        } catch (IllegalArgumentException ignored) {
                        }
                        return true;
                    }

                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        v.setAlpha(1.0f);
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
    }

    private void stopOverlayGracefully() {
        removeOverlayView();
        serviceRunning = false;
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public void onDestroy() {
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
