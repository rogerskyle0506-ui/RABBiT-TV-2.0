package com.rabbittv.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.hardware.display.DisplayManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.Display;
import android.os.Environment;
import android.provider.Settings;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Native Capacitor 6 Plugin (`RabbitUpdater`):
 *  1. Hardened GitHub-only background APK downloader with streaming SHA-256 verification,
 *     live `downloadProgress` events, Android `REQUEST_INSTALL_PACKAGES` permission prompt,
 *     FileProvider Package Installer + Play Protect handoff, & MY_PACKAGE_REPLACED auto-relaunch.
 *  2. Pure File & Storage permission helper (zero Photos/Media prompts) + persistent
 *     `/Documents/RABBiT-TV/` device vault for settings, search history, and TMDB/catalog disk caches.
 */
@CapacitorPlugin(name = "RabbitUpdater")
public class RabbitUpdaterPlugin extends Plugin {

    private static final String REPO_PATH_PREFIX = "/rogerskyle0506-ui/rabbit-tv-2.0/";
    private static final int MAX_REDIRECTS = 6;
    private static final int CONNECT_TIMEOUT_MS = 15_000;
    private static final int READ_TIMEOUT_MS = 45_000;
    private static final long DEFAULT_MAX_APK_BYTES = 1024L * 1024L * 1024L; // 1 GB default safety ceiling
    private static final long HARD_MAX_APK_BYTES = 2048L * 1024L * 1024L; // 2 GB upper bound (matches GitHub Releases limit)
    private static final long MAX_VAULT_FILE_BYTES = 8L * 1024L * 1024L; // 8 MB per cache/index file
    private static final long MAX_ARTWORK_FILE_BYTES = 2L * 1024L * 1024L; // 2 MB per cover art image
    private static final int REQ_CODE_LEGACY_STORAGE = 44019;

    private static final Set<String> ALLOWED_HOSTS = new HashSet<>(Arrays.asList(
        "github.com",
        "raw.githubusercontent.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "github-releases.githubusercontent.com"
    ));

    private static final Set<String> ALLOWED_ARTWORK_HOSTS = new HashSet<>(Arrays.asList(
        "image.tmdb.org",
        "media.themoviedb.org"
    ));

    private static final Set<String> ALLOWED_VAULT_FOLDERS = new HashSet<>(Arrays.asList(
        "settings",
        "history",
        "tmdb_cache",
        "catalog_cache",
        "updates"
    ));

    private static final Set<String> PROTECTED_TMDB_INDEX_FILES = new HashSet<>(Arrays.asList(
        "catalog_index.json",
        "catalog_snapshot_v1.json",
        "artwork_index.json",
        ".nomedia"
    ));

    private final ExecutorService ioExecutor = Executors.newFixedThreadPool(3);
    private final ExecutorService artworkExecutor = Executors.newFixedThreadPool(3);
    private final AtomicBoolean downloadInFlight = new AtomicBoolean(false);
    private DisplayManager displayManager;
    private DisplayManager.DisplayListener displayListener;

    // ─── Security Validation Helpers ─────────────────────────────────────────

    private static boolean isTrustedGitHubUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        try {
            URL u = new URL(rawUrl.trim());
            if (!"https".equalsIgnoreCase(u.getProtocol())) return false;
            String host = u.getHost() != null ? u.getHost().toLowerCase(Locale.US) : "";
            boolean hostOk = ALLOWED_HOSTS.contains(host) || host.endsWith(".githubusercontent.com");
            if (!hostOk) return false;
            if ("github.com".equals(host) || "raw.githubusercontent.com".equals(host)) {
                String pathLower = u.getPath() != null ? u.getPath().toLowerCase(Locale.US) : "";
                if (!pathLower.startsWith(REPO_PATH_PREFIX)) return false;
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static String sanitizeSegment(String raw, String fallback) {
        if (raw == null) return fallback;
        String clean = raw.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
        while (clean.contains("..")) {
            clean = clean.replace("..", "_");
        }
        if (clean.isEmpty() || clean.startsWith(".")) return fallback;
        return clean.length() > 96 ? clean.substring(0, 96) : clean;
    }

    private static String normalizeSha256(String raw) {
        if (raw == null) return "";
        String clean = raw.trim().toLowerCase(Locale.US);
        if (clean.startsWith("sha256:")) clean = clean.substring(7);
        return clean.matches("^[a-f0-9]{64}$") ? clean : "";
    }

    private static String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.US, "%02x", b));
        }
        return sb.toString();
    }

    // ─── Storage Permission & Vault Directory Resolution ─────────────────────

    private boolean isStoragePermissionGranted(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return Environment.isExternalStorageManager();
        }
        int write = ContextCompat.checkSelfPermission(ctx, Manifest.permission.WRITE_EXTERNAL_STORAGE);
        int read = ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_EXTERNAL_STORAGE);
        return write == PackageManager.PERMISSION_GRANTED && read == PackageManager.PERMISSION_GRANTED;
    }

    private File resolveVaultRoot(Context ctx, boolean preferShared) {
        if (preferShared && isStoragePermissionGranted(ctx)) {
            try {
                File docs = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS);
                if (docs != null) {
                    File sharedRoot = new File(docs, "RABBiT-TV");
                    if (sharedRoot.exists() || sharedRoot.mkdirs()) {
                        return sharedRoot;
                    }
                }
            } catch (Exception ignored) {
                // Fall back to app-private external files dir
            }
        }
        File extFiles = ctx.getExternalFilesDir(null);
        File fallbackRoot = extFiles != null ? new File(extFiles, "RABBiT-TV") : new File(ctx.getFilesDir(), "RABBiT-TV");
        if (!fallbackRoot.exists()) {
            //noinspection ResultOfMethodCallIgnored
            fallbackRoot.mkdirs();
        }
        return fallbackRoot;
    }

    private File resolveVaultFile(Context ctx, String folderRaw, String fileNameRaw, boolean preferShared) {
        String folder = sanitizeSegment(folderRaw, "catalog_cache").toLowerCase(Locale.US);
        if (!ALLOWED_VAULT_FOLDERS.contains(folder)) {
            folder = "catalog_cache";
        }
        String safeFile = sanitizeSegment(fileNameRaw, "data.json");
        File root = resolveVaultRoot(ctx, preferShared);
        File subDir = new File(root, folder);
        if (!subDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            subDir.mkdirs();
        }
        return new File(subDir, safeFile);
    }

    private static boolean isTrustedArtworkUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        try {
            URL u = new URL(rawUrl.trim());
            if (!"https".equalsIgnoreCase(u.getProtocol())) return false;
            String host = u.getHost() != null ? u.getHost().toLowerCase(Locale.US) : "";
            return ALLOWED_ARTWORK_HOSTS.contains(host);
        } catch (Exception e) {
            return false;
        }
    }

    private File resolveArtworkDir(Context ctx) {
        // Always keep cover art inside app-private external storage:
        // Android/data/com.rabbittv.app/files/RABBiT-TV/tmdb_cache/artwork/
        // Works with ZERO permissions, visible via USB Explorer, and never pollutes /Documents!
        File root = resolveVaultRoot(ctx, false);
        File tmdbDir = new File(root, "tmdb_cache");
        File artDir = new File(tmdbDir, "artwork");
        if (!artDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            artDir.mkdirs();
        }
        // Drop .nomedia so Android Gallery never indexes cached movie posters
        File noMedia = new File(artDir, ".nomedia");
        if (!noMedia.exists()) {
            try {
                //noinspection ResultOfMethodCallIgnored
                noMedia.createNewFile();
            } catch (Exception ignored) {}
        }
        return artDir;
    }

    private void collectFilesRecursive(File dir, List<File> out) {
        if (dir == null || !dir.exists() || !dir.isDirectory()) return;
        File[] list = dir.listFiles();
        if (list == null) return;
        for (File f : list) {
            if (f == null) continue;
            if (f.isDirectory()) {
                collectFilesRecursive(f, out);
            } else if (f.isFile() && !".nomedia".equals(f.getName())) {
                out.add(f);
            }
        }
    }

    // ─── Progress Event Emitter ──────────────────────────────────────────────

    private void emitProgress(String stage, int percent, long loaded, long total, String message) {
        JSObject ev = new JSObject();
        ev.put("stage", stage);
        ev.put("percent", Math.max(0, Math.min(100, percent)));
        if (loaded >= 0) ev.put("loadedBytes", loaded);
        if (total > 0) ev.put("totalBytes", total);
        if (message != null) ev.put("message", message);
        notifyListeners("downloadProgress", ev);
    }

    // ─── 1. In-App Background APK Download, SHA-256 Verify & Native Install ──

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        final String urlStr = call.getString("url", "");
        final String fileNameRaw = call.getString("fileName", "rabbittv-update.apk");
        final String expectedSha256 = normalizeSha256(call.getString("expectedSha256", ""));
        final boolean autoRelaunch = Boolean.TRUE.equals(call.getBoolean("autoRelaunch", true));
        final Double requestedMaxObj = call.getDouble("maxSizeBytes");
        final long effectiveMaxApkBytes = (requestedMaxObj != null && requestedMaxObj > 0)
            ? Math.max(DEFAULT_MAX_APK_BYTES, Math.min(HARD_MAX_APK_BYTES, requestedMaxObj.longValue()))
            : DEFAULT_MAX_APK_BYTES;

        if (!isTrustedGitHubUrl(urlStr)) {
            call.reject("Blocked untrusted APK download URL.");
            return;
        }

        final Context ctx = getContext();
        if (ctx == null) {
            call.reject("Android context unavailable.");
            return;
        }

        if (!downloadInFlight.compareAndSet(false, true)) {
            call.reject("An update download is already in progress.");
            return;
        }

        final String safeName = sanitizeSegment(fileNameRaw, "rabbittv-update.apk");
        final String finalApkName = safeName.toLowerCase(Locale.US).endsWith(".apk")
            ? safeName
            : safeName + ".apk";

        ioExecutor.execute(() -> {
            File targetApk = null;
            File tempFile = null;
            try {
                emitProgress("preparing", 4, 0, 0, "Connecting securely to GitHub...");

                // Download into private cache/updates (always works with FileProvider & zero storage permission!)
                File updatesDir = new File(ctx.getCacheDir(), "updates");
                if (!updatesDir.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    updatesDir.mkdirs();
                }
                RabbitUpdateReceiver.cleanupUpdateApks(ctx, null);

                targetApk = new File(updatesDir, finalApkName);
                tempFile = new File(updatesDir, finalApkName + ".part");
                if (tempFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                }

                // Follow up to 6 redirects, validating EVERY redirect hop stays on official GitHub hosts!
                HttpURLConnection conn = null;
                String currentUrl = urlStr.trim();
                for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
                    if (!isTrustedGitHubUrl(currentUrl)) {
                        throw new SecurityException("Blocked redirect to untrusted host.");
                    }
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                    conn.setReadTimeout(READ_TIMEOUT_MS);
                    conn.setRequestProperty("User-Agent", "RabbitTV-Updater");
                    conn.setRequestProperty("Accept", "application/octet-stream");
                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_PERM ||
                        code == HttpURLConnection.HTTP_MOVED_TEMP ||
                        code == HttpURLConnection.HTTP_SEE_OTHER ||
                        code == 307 || code == 308) {
                        String nextLoc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (nextLoc == null || nextLoc.trim().isEmpty()) {
                            throw new IllegalStateException("Redirect missing Location header.");
                        }
                        currentUrl = nextLoc.trim();
                        continue;
                    }
                    if (code < 200 || code >= 300) {
                        conn.disconnect();
                        throw new IllegalStateException("GitHub download returned HTTP " + code);
                    }
                    break;
                }

                if (conn == null) {
                    throw new IllegalStateException("Could not establish download connection.");
                }

                long contentLength = conn.getContentLengthLong();
                if (contentLength > effectiveMaxApkBytes) {
                    conn.disconnect();
                    throw new SecurityException(
                        String.format(
                            Locale.US,
                            "APK (%.1f MB) exceeds maximum allowed size (%.0f MB).",
                            contentLength / (1024.0 * 1024.0),
                            effectiveMaxApkBytes / (1024.0 * 1024.0)
                        )
                    );
                }

                // Verify device has enough free cache space before streaming a large APK
                if (contentLength > 0) {
                    long usableBytes = updatesDir.getUsableSpace();
                    long neededBytes = contentLength + (32L * 1024L * 1024L);
                    if (usableBytes > 0 && usableBytes < neededBytes) {
                        conn.disconnect();
                        throw new IllegalStateException(
                            String.format(
                                Locale.US,
                                "Not enough free storage (need %.0f MB, %.0f MB free).",
                                neededBytes / (1024.0 * 1024.0),
                                usableBytes / (1024.0 * 1024.0)
                            )
                        );
                    }
                }

                MessageDigest sha256Digest = MessageDigest.getInstance("SHA-256");
                long loaded = 0L;
                long lastEmitMs = 0L;

                try (InputStream in = new BufferedInputStream(conn.getInputStream(), 65536);
                     FileOutputStream out = new FileOutputStream(tempFile)) {
                    byte[] buf = new byte[65536];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        loaded += read;
                        if (loaded > effectiveMaxApkBytes) {
                            throw new SecurityException("Downloaded APK exceeded safety ceiling.");
                        }
                        out.write(buf, 0, read);
                        sha256Digest.update(buf, 0, read);

                        long now = System.currentTimeMillis();
                        if (now - lastEmitMs >= 160L) {
                            lastEmitMs = now;
                            int pct = contentLength > 0
                                ? (int) Math.min(94L, (loaded * 94L) / contentLength)
                                : 50;
                            emitProgress("downloading", pct, loaded, contentLength, null);
                        }
                    }
                    out.flush();
                } finally {
                    conn.disconnect();
                }

                if (loaded < 100_000L) {
                    throw new IllegalStateException("Downloaded APK is unexpectedly small (" + loaded + " bytes).");
                }

                // Cryptographic SHA-256 integrity check
                if (!expectedSha256.isEmpty()) {
                    emitProgress("verifying", 96, loaded, contentLength, "Verifying SHA-256 checksum...");
                    String actualSha256 = bytesToHex(sha256Digest.digest());
                    if (!expectedSha256.equals(actualSha256)) {
                        //noinspection ResultOfMethodCallIgnored
                        tempFile.delete();
                        emitProgress("error", 0, 0, 0, "Security Alert: APK SHA-256 mismatch! Install aborted.");
                        call.reject("SHA-256 checksum verification failed.");
                        return;
                    }
                }

                if (targetApk.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    targetApk.delete();
                }
                if (!tempFile.renameTo(targetApk)) {
                    throw new IllegalStateException("Could not finalize downloaded APK file.");
                }

                // Persist auto-relaunch flag & APK path for RabbitUpdateReceiver
                SharedPreferences prefs = ctx.getSharedPreferences(
                    RabbitUpdateReceiver.PREFS_NAME,
                    Context.MODE_PRIVATE
                );
                prefs.edit()
                    .putBoolean(RabbitUpdateReceiver.KEY_PENDING_RELAUNCH, autoRelaunch)
                    .putString(RabbitUpdateReceiver.KEY_LAST_APK_PATH, targetApk.getAbsolutePath())
                    .apply();

                // Check Android 8+ "Install unknown apps" permission before launching Package Installer
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                    !ctx.getPackageManager().canRequestPackageInstalls()) {
                    emitProgress(
                        "permission",
                        98,
                        loaded,
                        contentLength,
                        "Allow 'Install unknown apps' for RABBiT TV, then tap Update again!"
                    );
                    openUnknownSourcesSettings(ctx);
                    JSObject res = new JSObject();
                    res.put("ok", true);
                    res.put("permissionRequired", true);
                    res.put("apkPath", targetApk.getAbsolutePath());
                    call.resolve(res);
                    return;
                }

                // Launch Android Package Installer (triggers Play Protect scan & Install prompt!)
                emitProgress(
                    "installing",
                    100,
                    loaded,
                    contentLength,
                    "Opening Android Installer & Play Protect..."
                );
                launchPackageInstaller(ctx, targetApk);

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("permissionRequired", false);
                res.put("apkPath", targetApk.getAbsolutePath());
                call.resolve(res);

            } catch (Exception err) {
                if (tempFile != null && tempFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                }
                if (targetApk != null && targetApk.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    targetApk.delete();
                }
                emitProgress("error", 0, 0, 0, "Download failed: " + err.getMessage());
                call.reject("In-app APK update failed: " + err.getMessage());
            } finally {
                downloadInFlight.set(false);
            }
        });
    }

    private void openUnknownSourcesSettings(Context ctx) {
        if (getActivity() == null) return;
        getActivity().runOnUiThread(() -> {
            try {
                Intent permIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + ctx.getPackageName())
                );
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(permIntent);
            } catch (Exception fallbackErr) {
                // Fallback to App Info screen (also helps Android 13-16 Restricted Settings toggle!)
                try {
                    Intent appInfo = new Intent(
                        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + ctx.getPackageName())
                    );
                    appInfo.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(appInfo);
                } catch (Exception ignored) {}
            }
        });
    }

    private void launchPackageInstaller(Context ctx, File apkFile) {
        Uri apkUri = FileProvider.getUriForFile(
            ctx,
            ctx.getPackageName() + ".fileprovider",
            apkFile
        );

        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        installIntent.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
        installIntent.putExtra(Intent.EXTRA_RETURN_RESULT, false);

        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> ctx.startActivity(installIntent));
        } else {
            ctx.startActivity(installIntent);
        }
    }

    // ─── 2. Pure File & Storage Permission Management (NO Photos/Media!) ─────

    @PluginMethod
    public void hasStoragePermission(PluginCall call) {
        Context ctx = getContext();
        boolean granted = ctx != null && isStoragePermissionGranted(ctx);
        boolean canInstall = ctx != null && (
            Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
            ctx.getPackageManager().canRequestPackageInstalls()
        );
        JSObject res = new JSObject();
        res.put("granted", granted);
        res.put("canInstallPackages", canInstall);
        res.put("sdkInt", Build.VERSION.SDK_INT);
        call.resolve(res);
    }

    @PluginMethod
    public void requestStoragePermission(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null || getActivity() == null) {
            call.reject("Activity unavailable.");
            return;
        }
        if (isStoragePermissionGranted(ctx)) {
            JSObject res = new JSObject();
            res.put("granted", true);
            res.put("openedSettings", false);
            call.resolve(res);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getActivity().runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(
                        Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                        Uri.parse("package:" + ctx.getPackageName())
                    );
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(intent);
                } catch (Exception e) {
                    try {
                        Intent allFiles = new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION);
                        allFiles.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        ctx.startActivity(allFiles);
                    } catch (Exception ignored) {}
                }
            });
            JSObject res = new JSObject();
            res.put("granted", false);
            res.put("openedSettings", true);
            call.resolve(res);
            return;
        }

        // Android 10 and older: standard runtime storage permission (no photos!)
        getActivity().runOnUiThread(() -> ActivityCompat.requestPermissions(
            getActivity(),
            new String[] {
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
            },
            REQ_CODE_LEGACY_STORAGE
        ));
        JSObject res = new JSObject();
        res.put("granted", false);
        res.put("prompted", true);
        call.resolve(res);
    }

    // ─── 3. Persistent Local Device Vault & Disk Cache (Settings / History / TMDB) ─

    @PluginMethod
    public void writeVaultFile(PluginCall call) {
        final Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable.");
            return;
        }
        final String folder = call.getString("folder", "catalog_cache");
        final String fileName = call.getString("fileName", "data.json");
        final String content = call.getString("content", "");
        final boolean preferShared = Boolean.TRUE.equals(call.getBoolean("preferShared", true));

        if (content == null || content.length() > MAX_VAULT_FILE_BYTES) {
            call.reject("Vault payload exceeds 8 MB safety cap.");
            return;
        }

        ioExecutor.execute(() -> {
            try {
                File target = resolveVaultFile(ctx, folder, fileName, preferShared);
                File tmp = new File(target.getParentFile(), target.getName() + ".tmp");
                byte[] data = content.getBytes(StandardCharsets.UTF_8);
                try (FileOutputStream fos = new FileOutputStream(tmp)) {
                    fos.write(data);
                    fos.flush();
                }
                if (target.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    target.delete();
                }
                //noinspection ResultOfMethodCallIgnored
                tmp.renameTo(target);

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("bytes", data.length);
                res.put("sharedStorage", preferShared && isStoragePermissionGranted(ctx));
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Failed writing device vault file: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void readVaultFile(PluginCall call) {
        final Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable.");
            return;
        }
        final String folder = call.getString("folder", "catalog_cache");
        final String fileName = call.getString("fileName", "data.json");
        final boolean preferShared = Boolean.TRUE.equals(call.getBoolean("preferShared", true));

        ioExecutor.execute(() -> {
            try {
                File target = resolveVaultFile(ctx, folder, fileName, preferShared);
                if (!target.exists()) {
                    // Fallback check in the opposite vault root so pre-migration files remain readable
                    File alt = resolveVaultFile(ctx, folder, fileName, !preferShared);
                    if (alt.exists()) {
                        target = alt;
                    }
                }
                if (!target.exists() || !target.isFile() || target.length() > MAX_VAULT_FILE_BYTES) {
                    JSObject res = new JSObject();
                    res.put("exists", false);
                    res.put("content", "");
                    call.resolve(res);
                    return;
                }

                ByteArrayOutputStream baos = new ByteArrayOutputStream((int) Math.min(target.length(), 65536));
                try (InputStream in = new FileInputStream(target)) {
                    byte[] buf = new byte[8192];
                    int r;
                    while ((r = in.read(buf)) != -1) {
                        baos.write(buf, 0, r);
                    }
                }
                JSObject res = new JSObject();
                res.put("exists", true);
                res.put("content", new String(baos.toByteArray(), StandardCharsets.UTF_8));
                res.put("updatedAt", target.lastModified());
                res.put("bytes", target.length());
                call.resolve(res);
            } catch (Exception e) {
                JSObject res = new JSObject();
                res.put("exists", false);
                res.put("content", "");
                call.resolve(res);
            }
        });
    }

    @PluginMethod
    public void deleteVaultFile(PluginCall call) {
        final Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable.");
            return;
        }
        final String folder = call.getString("folder", "catalog_cache");
        final String fileName = call.getString("fileName", "data.json");

        ioExecutor.execute(() -> {
            boolean deleted = false;
            try {
                File f1 = resolveVaultFile(ctx, folder, fileName, true);
                if (f1.exists()) deleted |= f1.delete();
                File f2 = resolveVaultFile(ctx, folder, fileName, false);
                if (f2.exists()) deleted |= f2.delete();
            } catch (Exception ignored) {}
            JSObject res = new JSObject();
            res.put("deleted", deleted);
            call.resolve(res);
        });
    }

    /**
     * Enforces strict age & disk-size caps on `tmdb_cache` / `catalog_cache` so
     * 8 GB / 16 GB Fire Sticks never fill up while cutting TMDB & GitHub traffic!
     */
    /**
     * Downloads a TMDB cover art or backdrop image directly to
     * `Android/data/com.rabbittv.app/files/RABBiT-TV/tmdb_cache/artwork/<fileName>`
     * as a real binary image file (zero base64/localStorage bloat!).
     */
    @PluginMethod
    public void downloadArtworkToVault(PluginCall call) {
        final Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable.");
            return;
        }
        final String urlStr = call.getString("url", "");
        final String fileNameRaw = call.getString("fileName", "");
        if (!isTrustedArtworkUrl(urlStr)) {
            call.reject("Blocked untrusted artwork URL.");
            return;
        }

        final String safeName = sanitizeSegment(fileNameRaw, "poster.jpg");
        artworkExecutor.execute(() -> {
            try {
                File artDir = resolveArtworkDir(ctx);
                File target = new File(artDir, safeName);
                if (target.exists() && target.isFile() && target.length() > 512L) {
                    // Refresh mtime for LRU retention
                    //noinspection ResultOfMethodCallIgnored
                    target.setLastModified(System.currentTimeMillis());
                    JSObject res = new JSObject();
                    res.put("ok", true);
                    res.put("cached", true);
                    res.put("fileName", safeName);
                    res.put("localPath", target.getAbsolutePath());
                    res.put("bytes", target.length());
                    call.resolve(res);
                    return;
                }

                File tmp = new File(artDir, safeName + ".part");
                HttpURLConnection conn = (HttpURLConnection) new URL(urlStr.trim()).openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(10_000);
                conn.setReadTimeout(14_000);
                conn.setRequestProperty("User-Agent", "RabbitTV-ArtworkCache");
                conn.setRequestProperty("Accept", "image/webp,image/jpeg,image/png,*/*");

                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    conn.disconnect();
                    JSObject res = new JSObject();
                    res.put("ok", false);
                    res.put("status", code);
                    call.resolve(res);
                    return;
                }

                long loaded = 0L;
                try (InputStream in = new BufferedInputStream(conn.getInputStream(), 8192);
                     FileOutputStream out = new FileOutputStream(tmp)) {
                    byte[] buf = new byte[8192];
                    int r;
                    while ((r = in.read(buf)) != -1) {
                        loaded += r;
                        if (loaded > MAX_ARTWORK_FILE_BYTES) {
                            throw new SecurityException("Artwork image exceeds 2 MB limit.");
                        }
                        out.write(buf, 0, r);
                    }
                    out.flush();
                } finally {
                    conn.disconnect();
                }

                if (loaded < 256L) {
                    //noinspection ResultOfMethodCallIgnored
                    tmp.delete();
                    JSObject res = new JSObject();
                    res.put("ok", false);
                    call.resolve(res);
                    return;
                }

                if (target.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    target.delete();
                }
                if (!tmp.renameTo(target)) {
                    //noinspection ResultOfMethodCallIgnored
                    tmp.delete();
                    JSObject res = new JSObject();
                    res.put("ok", false);
                    call.resolve(res);
                    return;
                }

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("cached", false);
                res.put("fileName", safeName);
                res.put("localPath", target.getAbsolutePath());
                res.put("bytes", loaded);
                call.resolve(res);
            } catch (Exception e) {
                JSObject res = new JSObject();
                res.put("ok", false);
                res.put("error", e.getMessage());
                call.resolve(res);
            }
        });
    }

    /**
     * Returns the directory path and all currently cached cover-art filenames so JS can
     * resolve `Capacitor.convertFileSrc(artworkDir + "/" + fileName)` synchronously in 0ms!
     */
    @PluginMethod
    public void listVaultArtwork(PluginCall call) {
        final Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable.");
            return;
        }
        ioExecutor.execute(() -> {
            JSArray filesArr = new JSArray();
            long totalBytes = 0L;
            File artDir = resolveArtworkDir(ctx);
            try {
                File[] list = artDir.listFiles();
                if (list != null) {
                    for (File f : list) {
                        if (f != null && f.isFile() && f.length() > 256L &&
                            !f.getName().endsWith(".part") && !".nomedia".equals(f.getName())) {
                            filesArr.put(f.getName());
                            totalBytes += f.length();
                        }
                    }
                }
            } catch (Exception ignored) {}

            JSObject res = new JSObject();
            res.put("artworkDir", artDir.getAbsolutePath());
            res.put("files", filesArr);
            res.put("count", filesArr.length());
            res.put("totalKB", Math.round(totalBytes / 1024.0));
            call.resolve(res);
        });
    }

    @PluginMethod
    public void pruneVaultCache(PluginCall call) {
        final Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable.");
            return;
        }
        final String folder = call.getString("folder", "tmdb_cache");
        final long maxAgeMs = call.getInt("maxAgeHours", 72) * 3600L * 1000L;
        final long maxBytes = call.getInt("maxMB", 50) * 1024L * 1024L;
        final boolean preferShared = Boolean.TRUE.equals(call.getBoolean("preferShared", false));

        ioExecutor.execute(() -> {
            int removed = 0;
            long remainingBytes = 0L;
            try {
                File dir = resolveVaultFile(ctx, folder, "_probe", preferShared).getParentFile();
                List<File> allFiles = new ArrayList<>();
                collectFilesRecursive(dir, allFiles);
                if (!allFiles.isEmpty()) {
                    long now = System.currentTimeMillis();
                    allFiles.sort(Comparator.comparingLong(File::lastModified));
                    long total = 0L;
                    for (File f : allFiles) total += f.length();

                    for (File f : allFiles) {
                        if (PROTECTED_TMDB_INDEX_FILES.contains(f.getName())) continue;
                        boolean expired = maxAgeMs > 0 && (now - f.lastModified()) > maxAgeMs;
                        if (expired || total > maxBytes) {
                            long sz = f.length();
                            if (f.delete()) {
                                total -= sz;
                                removed++;
                            }
                        }
                    }
                    remainingBytes = Math.max(0L, total);
                }
            } catch (Exception ignored) {}

            JSObject res = new JSObject();
            res.put("removedCount", removed);
            res.put("remainingBytes", remainingBytes);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void getVaultStats(PluginCall call) {
        final Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable.");
            return;
        }
        ioExecutor.execute(() -> {
            long totalBytes = 0L;
            int fileCount = 0;
            int artworkCount = 0;
            try {
                Set<String> seenPaths = new HashSet<>();
                File[] roots = new File[] {
                    resolveVaultRoot(ctx, false),
                    resolveVaultRoot(ctx, true)
                };
                for (File root : roots) {
                    if (root == null || !root.exists()) continue;
                    String rootPath = root.getAbsolutePath();
                    if (!seenPaths.add(rootPath)) continue;
                    for (String sub : ALLOWED_VAULT_FOLDERS) {
                        List<File> files = new ArrayList<>();
                        collectFilesRecursive(new File(root, sub), files);
                        for (File f : files) {
                            fileCount++;
                            totalBytes += f.length();
                            if (f.getParentFile() != null && "artwork".equals(f.getParentFile().getName())) {
                                artworkCount++;
                            }
                        }
                    }
                }
            } catch (Exception ignored) {}

            JSObject res = new JSObject();
            res.put("storageGranted", isStoragePermissionGranted(ctx));
            res.put("fileCount", fileCount);
            res.put("artworkCount", artworkCount);
            res.put("totalBytes", totalBytes);
            res.put("totalKB", Math.round(totalBytes / 1024.0));
            call.resolve(res);
        });
    }

    // ─── 4. Permanent Native Android Hardware Identity (Survives Uninstall/Reinstall!) ─

    private static String sha256String(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(raw.getBytes(StandardCharsets.UTF_8));
            return bytesToHex(hash);
        } catch (Exception e) {
            return "";
        }
    }

    @PluginMethod
    public void getDeviceHardwareIdentity(PluginCall call) {
        final Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable.");
            return;
        }
        try {
            String rawAndroidId = Settings.Secure.getString(
                ctx.getContentResolver(),
                Settings.Secure.ANDROID_ID
            );
            String androidIdHash = "";
            if (rawAndroidId != null && !rawAndroidId.trim().isEmpty()) {
                androidIdHash = sha256String("rabtv-ssaid-v1:" + rawAndroidId.trim().toLowerCase(Locale.US));
            }

            String manufacturer = Build.MANUFACTURER != null ? Build.MANUFACTURER.trim() : "";
            String brand = Build.BRAND != null ? Build.BRAND.trim() : "";
            String model = Build.MODEL != null ? Build.MODEL.trim() : "";
            String device = Build.DEVICE != null ? Build.DEVICE.trim() : "";
            String hardware = Build.HARDWARE != null ? Build.HARDWARE.trim() : "";
            String board = Build.BOARD != null ? Build.BOARD.trim() : "";
            String product = Build.PRODUCT != null ? Build.PRODUCT.trim() : "";
            String osVersion = Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE.trim() : "";
            String abi = (Build.SUPPORTED_ABIS != null && Build.SUPPORTED_ABIS.length > 0 && Build.SUPPORTED_ABIS[0] != null)
                ? Build.SUPPORTED_ABIS[0]
                : "";
            String buildFpHash = Build.FINGERPRINT != null
                ? sha256String("rabtv-bfp-v1:" + Build.FINGERPRINT).substring(0, 24)
                : "";

            String signature = String.format(
                Locale.US,
                "Android %s • %s %s (%s/%s)",
                osVersion.isEmpty() ? String.valueOf(Build.VERSION.SDK_INT) : osVersion,
                manufacturer,
                model,
                hardware,
                board
            ).replaceAll("\\s+", " ").trim();

            JSObject res = new JSObject();
            res.put("androidIdHash", androidIdHash);
            res.put("manufacturer", manufacturer);
            res.put("brand", brand);
            res.put("model", model);
            res.put("device", device);
            res.put("hardware", hardware);
            res.put("board", board);
            res.put("product", product);
            res.put("osVersion", osVersion);
            res.put("sdkInt", Build.VERSION.SDK_INT);
            res.put("abi", abi);
            res.put("buildFingerprintHash", buildFpHash);
            res.put("signature", signature);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Could not read hardware identity: " + e.getMessage());
        }
    }

    // ─── 5. Native Device Cast Picker, External Display Watcher & Landscape Lock ─

    @Override
    public void load() {
        super.load();
        Context ctx = getContext();
        if (ctx == null) return;
        try {
            displayManager = (DisplayManager) ctx.getSystemService(Context.DISPLAY_SERVICE);
            if (displayManager != null) {
                displayListener = new DisplayManager.DisplayListener() {
                    @Override
                    public void onDisplayAdded(int displayId) {
                        emitCastDisplayState();
                    }

                    @Override
                    public void onDisplayRemoved(int displayId) {
                        emitCastDisplayState();
                    }

                    @Override
                    public void onDisplayChanged(int displayId) {
                        emitCastDisplayState();
                    }
                };
                displayManager.registerDisplayListener(displayListener, new Handler(Looper.getMainLooper()));
            }
        } catch (Exception ignored) {}
    }

    @Override
    protected void handleOnDestroy() {
        try {
            if (displayManager != null && displayListener != null) {
                displayManager.unregisterDisplayListener(displayListener);
            }
        } catch (Exception ignored) {}
        super.handleOnDestroy();
    }

    private JSObject buildCastDisplayStateObject() {
        JSObject res = new JSObject();
        boolean isCasting = false;
        int displayCount = 1;
        String displayName = "";

        try {
            Context ctx = getContext();
            DisplayManager dm = displayManager != null
                ? displayManager
                : (ctx != null ? (DisplayManager) ctx.getSystemService(Context.DISPLAY_SERVICE) : null);
            if (dm != null) {
                Display[] pres = dm.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION);
                Display[] all = dm.getDisplays();
                displayCount = all != null ? all.length : 1;
                if (pres != null && pres.length > 0 && pres[0] != null) {
                    isCasting = true;
                    displayName = pres[0].getName() != null ? pres[0].getName() : "External TV";
                } else if (all != null && all.length > 1) {
                    for (Display d : all) {
                        if (d != null && d.getDisplayId() != Display.DEFAULT_DISPLAY) {
                            isCasting = true;
                            displayName = d.getName() != null ? d.getName() : "External Display";
                            break;
                        }
                    }
                }
            }
        } catch (Exception ignored) {}

        res.put("isCasting", isCasting);
        res.put("displayCount", displayCount);
        res.put("displayName", displayName);
        return res;
    }

    private void emitCastDisplayState() {
        try {
            notifyListeners("castStateChanged", buildCastDisplayStateObject());
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void getCastDisplayState(PluginCall call) {
        call.resolve(buildCastDisplayStateObject());
    }

    @PluginMethod
    public void openNativeCastPicker(PluginCall call) {
        final Context ctx = getContext();
        if (ctx == null || getActivity() == null) {
            call.reject("Activity unavailable.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            String launchedVia = "";
            Intent[] candidates = new Intent[] {
                new Intent(Settings.ACTION_CAST_SETTINGS),
                new Intent("android.settings.WIFI_DISPLAY_SETTINGS"),
                new Intent("com.samsung.wfd.LAUNCH_WFD_PICKER_DLG"),
                ctx.getPackageManager().getLaunchIntentForPackage("com.samsung.android.smartmirroring"),
                new Intent(Settings.ACTION_SETTINGS)
            };

            for (Intent candidate : candidates) {
                if (candidate == null) continue;
                try {
                    candidate.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(candidate);
                    launchedVia = candidate.getAction() != null ? candidate.getAction() : "smart_view";
                    break;
                } catch (Exception ignored) {
                    // Try next OEM/Android Cast intent
                }
            }

            JSObject res = buildCastDisplayStateObject();
            res.put("opened", !launchedVia.isEmpty());
            res.put("launchedVia", launchedVia);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void setOrientationMode(PluginCall call) {
        final String mode = call.getString("mode", "unlock").toLowerCase(Locale.US);
        if (getActivity() == null) {
            call.reject("Activity unavailable.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                if ("landscape".equals(mode)) {
                    getActivity().setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                } else if ("portrait".equals(mode)) {
                    getActivity().setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
                } else {
                    getActivity().setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                }
                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("mode", mode);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Failed to set orientation: " + e.getMessage());
            }
        });
    }
}