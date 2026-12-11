package com.rabbittv.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Environment;

import java.io.File;

/**
 * Triggered automatically by Android (`MY_PACKAGE_REPLACED`) when RABBiT TV
 * finishes installing an update over itself:
 *  1. Cleans up leftover downloaded `.apk` installer files to keep storage free.
 *  2. Automatically relaunches MainActivity if the update was triggered in-app.
 */
public class RabbitUpdateReceiver extends BroadcastReceiver {
    public static final String PREFS_NAME = "rabtv_native_updater_prefs";
    public static final String KEY_PENDING_RELAUNCH = "pending_auto_relaunch";
    public static final String KEY_LAST_APK_PATH = "last_downloaded_apk_path";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) return;

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean shouldRelaunch = prefs.getBoolean(KEY_PENDING_RELAUNCH, false);
        String lastApkPath = prefs.getString(KEY_LAST_APK_PATH, "");

        // Clean up downloaded update APK cleanly
        cleanupUpdateApks(context, lastApkPath);

        prefs.edit()
            .putBoolean(KEY_PENDING_RELAUNCH, false)
            .remove(KEY_LAST_APK_PATH)
            .apply();

        if (shouldRelaunch) {
            try {
                Intent launchIntent = context.getPackageManager()
                    .getLaunchIntentForPackage(context.getPackageName());
                if (launchIntent == null) {
                    launchIntent = new Intent(context, MainActivity.class);
                }
                launchIntent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK |
                    Intent.FLAG_ACTIVITY_CLEAR_TOP |
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
                );
                context.startActivity(launchIntent);
            } catch (Exception ignored) {
                // Android TV / background restrictions may defer launch safely
            }
        }
    }

    public static void cleanupUpdateApks(Context context, String specificPath) {
        try {
            if (specificPath != null && !specificPath.isEmpty()) {
                File f = new File(specificPath);
                if (f.exists() && f.isFile() && f.getName().endsWith(".apk")) {
                    //noinspection ResultOfMethodCallIgnored
                    f.delete();
                }
            }
        } catch (Exception ignored) {}

        // Also sweep private cache/updates and shared Documents/RABBiT-TV/updates
        try {
            sweepApkDir(new File(context.getCacheDir(), "updates"));
            File docs = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS);
            if (docs != null) {
                sweepApkDir(new File(new File(docs, "RABBiT-TV"), "updates"));
            }
        } catch (Exception ignored) {}
    }

    private static void sweepApkDir(File dir) {
        if (dir == null || !dir.exists() || !dir.isDirectory()) return;
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f != null && f.isFile()) {
                String lower = f.getName().toLowerCase();
                if (lower.endsWith(".apk") || lower.endsWith(".apk.part")) {
                    //noinspection ResultOfMethodCallIgnored
                    f.delete();
                }
            }
        }
    }
}