package com.rabbittv.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

/**
 * RABBiT TV Native Background Keep-Alive & Radio Foreground Service.
 *
 * Keeps the Android process, WebView JS timers, Lobby Radio audio stream, and
 * background notification polling alive when the user minimizes RABBiT TV or
 * switches to another app (Android 8 through Android 16 / API 36 compatible).
 */
public class RabbitBackgroundService extends Service {

    public static final String CHANNEL_BG_ALIVE = "rabbittv_bg_alive";
    public static final String CHANNEL_ALERTS = "rabbittv_alerts";
    public static final int FOREGROUND_NOTIF_ID = 4201;

    public static final String ACTION_START = "com.rabbittv.app.action.START_BG";
    public static final String ACTION_UPDATE = "com.rabbittv.app.action.UPDATE_BG";
    public static final String ACTION_STOP = "com.rabbittv.app.action.STOP_BG";

    public static final String EXTRA_TITLE = "extra_title";
    public static final String EXTRA_SUBTITLE = "extra_subtitle";
    public static final String EXTRA_RADIO_ACTIVE = "extra_radio_active";

    private PowerManager.WakeLock cpuWakeLock;
    private WifiManager.WifiLock wifiLock;

    @Override
    public void onCreate() {
        super.onCreate();
        ensureNotificationChannels(this);
        acquireLocks();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;

        if (ACTION_STOP.equals(action)) {
            releaseLocks();
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }

        String title = intent != null && intent.getStringExtra(EXTRA_TITLE) != null
                ? intent.getStringExtra(EXTRA_TITLE)
                : "RABBiT TV Active";
        String subtitle = intent != null && intent.getStringExtra(EXTRA_SUBTITLE) != null
                ? intent.getStringExtra(EXTRA_SUBTITLE)
                : "Running in background • Tap to return";
        boolean radioActive = intent != null && intent.getBooleanExtra(EXTRA_RADIO_ACTIVE, false);

        Notification notification = buildPersistentNotification(title, subtitle, radioActive);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                        FOREGROUND_NOTIF_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                );
            } else {
                startForeground(FOREGROUND_NOTIF_ID, notification);
            }
        } catch (Exception e) {
            // Fallback for older OEM ROMs if foregroundServiceType throws
            try {
                startForeground(FOREGROUND_NOTIF_ID, notification);
            } catch (Exception ignored) {
                // Prevent crash if background FGS start was denied by OS battery saver
            }
        }

        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        releaseLocks();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private Notification buildPersistentNotification(String title, String subtitle, boolean radioActive) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setAction(Intent.ACTION_MAIN);
        openIntent.addCategory(Intent.CATEGORY_LAUNCHER);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NEW_TASK);

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        PendingIntent openPendingIntent = PendingIntent.getActivity(this, 100, openIntent, piFlags);

        Intent stopIntent = new Intent(this, RabbitBackgroundService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPendingIntent = PendingIntent.getService(this, 101, stopIntent, piFlags);

        int smallIcon = getApplicationInfo().icon;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_BG_ALIVE)
                .setSmallIcon(smallIcon)
                .setContentTitle(title)
                .setContentText(subtitle)
                .setContentIntent(openPendingIntent)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(radioActive ? NotificationCompat.CATEGORY_TRANSPORT : NotificationCompat.CATEGORY_SERVICE)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop Background", stopPendingIntent);

        return builder.build();
    }

    public static void ensureNotificationChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        // 1. Silent persistent channel for background keep-alive & lobby radio
        if (nm.getNotificationChannel(CHANNEL_BG_ALIVE) == null) {
            NotificationChannel bgChannel = new NotificationChannel(
                    CHANNEL_BG_ALIVE,
                    "RABBiT TV Background & Radio",
                    NotificationManager.IMPORTANCE_LOW
            );
            bgChannel.setDescription("Keeps RABBiT TV session, radio playback, and notifications active in the background.");
            bgChannel.setSound(null, null);
            bgChannel.enableVibration(false);
            bgChannel.setShowBadge(false);
            nm.createNotificationChannel(bgChannel);
        }

        // 2. High-priority alert channel with custom Soviet Power Supreme sound
        if (nm.getNotificationChannel(CHANNEL_ALERTS) == null) {
            NotificationChannel alertChannel = new NotificationChannel(
                    CHANNEL_ALERTS,
                    "RABBiT TV Messages & Alerts",
                    NotificationManager.IMPORTANCE_HIGH
            );
            alertChannel.setDescription("Instant chat replies, activation updates, and admin alerts.");
            alertChannel.enableVibration(true);
            alertChannel.setShowBadge(true);

            int rawSoundRes = context.getResources().getIdentifier(
                    "soviet_power_supreme",
                    "raw",
                    context.getPackageName()
            );
            if (rawSoundRes != 0) {
                Uri soundUri = Uri.parse("android.resource://" + context.getPackageName() + "/" + rawSoundRes);
                AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build();
                alertChannel.setSound(soundUri, attrs);
            }
            nm.createNotificationChannel(alertChannel);
        }
    }

    /**
     * Fires an instant high-priority Android notification (works even when app is minimized).
     */
    public static void showAlertNotification(Context context, int notifId, String title, String body) {
        ensureNotificationChannels(context);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setAction(Intent.ACTION_MAIN);
        openIntent.addCategory(Intent.CATEGORY_LAUNCHER);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NEW_TASK);

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent openPendingIntent = PendingIntent.getActivity(context, notifId, openIntent, piFlags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ALERTS)
                .setSmallIcon(context.getApplicationInfo().icon)
                .setContentTitle(title != null ? title : "RABBiT TV")
                .setContentText(body != null ? body : "New activity in RABBiT TV")
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body != null ? body : ""))
                .setContentIntent(openPendingIntent)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);

        try {
            nm.notify(notifId, builder.build());
        } catch (SecurityException ignored) {
            // POST_NOTIFICATIONS not yet granted on Android 13+
        }
    }

    private void acquireLocks() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && (cpuWakeLock == null || !cpuWakeLock.isHeld())) {
                cpuWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "RabbitTV:BackgroundKeepAlive");
                cpuWakeLock.setReferenceCounted(false);
                // 8-hour safety timeout avoids indefinite battery drain if OS kills abnormally
                cpuWakeLock.acquire(8L * 60L * 60L * 1000L);
            }
        } catch (Exception ignored) {
        }

        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null && (wifiLock == null || !wifiLock.isHeld())) {
                int lockMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                        ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                        : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                wifiLock = wm.createWifiLock(lockMode, "RabbitTV:BackgroundWifi");
                wifiLock.setReferenceCounted(false);
                wifiLock.acquire();
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseLocks() {
        try {
            if (cpuWakeLock != null && cpuWakeLock.isHeld()) {
                cpuWakeLock.release();
            }
        } catch (Exception ignored) {
        }
        try {
            if (wifiLock != null && wifiLock.isHeld()) {
                wifiLock.release();
            }
        } catch (Exception ignored) {
        }
    }
}
