import fs from "node:fs";
import path from "node:path";

const DEFAULT_MANIFEST = path.resolve(
  process.cwd(),
  "src-tauri/gen/android/app/src/main/AndroidManifest.xml",
);

const REQUIRED_PERMISSIONS = [
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS",
  "android.permission.REQUEST_INSTALL_PACKAGES",
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK",
  "android.permission.WAKE_LOCK",
];

const MARKER = "KafiAndroid";
const PATCH_VERSION_MARKER = "takeAuthUrl";
const WORK_RUNTIME_DEP = 'implementation("androidx.work:work-runtime:2.10.0")';
const PROGUARD_MARKER = "# Kafi WorkManager, Room, and WebView JS bridge keep rules";
const PROGUARD_RULES = `
${PROGUARD_MARKER}
-keep class androidx.work.** { *; }
-keep class androidx.room.** { *; }
-keep class androidx.startup.** { *; }
-keep class * extends androidx.work.ListenableWorker { *; }
-keep class * extends androidx.room.RoomDatabase { *; }
-keep class com.zuddin.kafi.UpdateCheckWorker { *; }
-keep class com.zuddin.kafi.PlaybackService { *; }
-keepclassmembers class com.zuddin.kafi.MainActivity$KafiBridge {
    @android.webkit.JavascriptInterface <methods>;
}
`;

const FILE_PROVIDER_MARKER = "androidx.core.content.FileProvider";
const FILE_PROVIDER_XML = `        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths" />
        </provider>`;

const AUTH_LINK_MARKER = 'android:scheme="kafi"';
/** Google sign-in comes back from the phone's browser as kafi://auth/callback?code=…&state=… */
const AUTH_LINK_XML = `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="kafi" android:host="auth" />
            </intent-filter>`;

const PLAYBACK_SERVICE_MARKER = ".PlaybackService";
const PLAYBACK_SERVICE_XML = `        <service
            android:name=".PlaybackService"
            android:exported="false"
            android:foregroundServiceType="mediaPlayback" />`;

const FILE_PATHS_XML = `<?xml version="1.0" encoding="utf-8"?>
<paths>
    <cache-path name="apk_updates" path="." />
</paths>
`;

/**
 * Rewrites the generated MainActivity to:
 * 1. Draw the page behind the status and navigation bars (edge to edge) and hand their heights to the
 *    page as --safe-top / --safe-bottom, so only the controls step around them. Side insets
 *    (cutouts, a landscape navigation bar) and the keyboard are still padded natively.
 * 2. Expose window.KafiAndroid (setKeepAwake, setBackIntercept, setPlaybackActive,
 *    setSystemBars, setImmersive, downloadAndInstallApk, installCachedApk).
 * 3. Keep the WebView's JavaScript running in the background while murottal plays: wry calls
 *    WebView.onPause() when the activity pauses, which freezes the page, so the next ayah would
 *    only start once the app is reopened. A mediaPlayback foreground service keeps the process alive.
 * 4. Sign in with Google: open Google in the phone's browser (openExternal) and take the
 *    kafi://auth link it comes back with (takeAuthUrl, window.__kafiAuthReturn).
 * Keeps the generated package line; idempotent.
 */
export function patchMainActivity(kotlin) {
  if (kotlin.includes(MARKER) && kotlin.includes(PATCH_VERSION_MARKER)) return kotlin;
  const pkg = kotlin.match(/^package\s+[\w.]+/m);
  if (!pkg) throw new Error("Invalid MainActivity.kt: missing package line");
  return `${pkg[0]}

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

class MainActivity : TauriActivity() {
  private var webViewRef: WebView? = null
  @Volatile private var playbackActive = false
  @Volatile private var safeTopDp = 0f
  @Volatile private var safeBottomDp = 0f
  /** The kafi://auth link Google's sign-in came back with, until the page takes it. */
  @Volatile private var pendingAuthUrl: String? = null
  private val backCallback = object : OnBackPressedCallback(false) {
    override fun handleOnBackPressed() {
      webViewRef?.evaluateJavascript("window.__kafiHandleBack?.()", null)
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { v, windowInsets ->
      val bars = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      val ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime())
      val keyboardOpen = ime.bottom > bars.bottom
      v.setPadding(bars.left, 0, bars.right, if (keyboardOpen) ime.bottom else 0)
      // Report the bars' room even while focus mode hides them, so hiding them moves nothing.
      val room = windowInsets.getInsetsIgnoringVisibility(WindowInsetsCompat.Type.systemBars())
      val cutout = windowInsets.getInsets(WindowInsetsCompat.Type.displayCutout())
      val density = resources.displayMetrics.density
      safeTopDp = maxOf(room.top, cutout.top) / density
      safeBottomDp = if (keyboardOpen) 0f else maxOf(room.bottom, cutout.bottom) / density
      pushSafeArea()
      WindowInsetsCompat.CONSUMED
    }
    scheduleUpdateWorker()
    requestNotificationPermissionOnce()
    captureAuthLink(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    captureAuthLink(intent)
  }

  /** Keeps a kafi://auth link for the page and tells a page that is already running. */
  private fun captureAuthLink(intent: Intent?) {
    val data = intent?.data ?: return
    if (data.scheme != "kafi" || data.host != "auth") return
    pendingAuthUrl = data.toString()
    webViewRef?.evaluateJavascript("window.__kafiAuthReturn?.()", null)
  }

  private fun scheduleUpdateWorker() {
    try {
      val constraints = Constraints.Builder()
        .setRequiredNetworkType(NetworkType.CONNECTED)
        .build()
      val request = PeriodicWorkRequestBuilder<UpdateCheckWorker>(12, TimeUnit.HOURS)
        .setConstraints(constraints)
        .build()
      WorkManager.getInstance(applicationContext).enqueueUniquePeriodicWork(
        "kafi_update_check",
        ExistingPeriodicWorkPolicy.KEEP,
        request
      )
    } catch (_: Throwable) {
      // Non-fatal: in-app foreground check still runs.
    }
  }

  private fun requestNotificationPermissionOnce() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
    val granted = ContextCompat.checkSelfPermission(
      this,
      Manifest.permission.POST_NOTIFICATIONS
    ) == PackageManager.PERMISSION_GRANTED
    if (granted) return
    val prefs = getSharedPreferences("kafi_updater", Context.MODE_PRIVATE)
    if (prefs.getBoolean("asked_notif_perm", false)) return
    prefs.edit().putBoolean("asked_notif_perm", true).apply()
    ActivityCompat.requestPermissions(
      this,
      arrayOf(Manifest.permission.POST_NOTIFICATIONS),
      7002
    )
  }

  override fun onPause() {
    super.onPause()
    // wry pauses the WebView here, which freezes JavaScript; murottal moves from ayah to ayah in
    // JavaScript, so undo it while playback is on.
    if (playbackActive) webViewRef?.onResume()
  }

  override fun onDestroy() {
    PlaybackService.onAction = null
    if (playbackActive) {
      playbackActive = false
      stopService(Intent(this, PlaybackService::class.java))
    }
    super.onDestroy()
  }

  private fun applyPlayback(on: Boolean, title: String) {
    val wasActive = playbackActive
    playbackActive = on
    if (on) {
      if (PlaybackService.isRunning) {
        PlaybackService.updateTitle(this, title)
      } else {
        try {
          val intent = Intent(this, PlaybackService::class.java).putExtra(PlaybackService.EXTRA_TITLE, title)
          ContextCompat.startForegroundService(this, intent)
        } catch (_: Throwable) {
          // Starting a foreground service from the background is refused on Android 12+;
          // the WebView still keeps running while the activity is alive.
        }
      }
    } else {
      if (wasActive || PlaybackService.isRunning) {
        stopService(Intent(this, PlaybackService::class.java))
      }
      // Playback stopped while in the background: let the WebView pause as wry intended.
      if (wasActive && !lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
        webViewRef?.onPause()
      }
    }
  }

  /** Tells the page how much of the top and bottom the system bars cover (see getSafeArea). */
  private fun pushSafeArea() {
    webViewRef?.evaluateJavascript(
      "window.__kafiSafeArea?.(\${safeTopDp}, \${safeBottomDp})",
      null
    )
  }

  override fun onWebViewCreate(webView: WebView) {
    webViewRef = webView
    // The notification's "Jeda" button pauses murottal in the page.
    PlaybackService.onAction = { action ->
      runOnUiThread {
        webViewRef?.evaluateJavascript("window.__kafiMediaAction?.('$action')", null)
      }
    }
    webView.addJavascriptInterface(KafiBridge(), "${MARKER}")
    // Register after Tauri's AppPlugin so our callback sits above it when an overlay is open.
    backCallback.remove()
    onBackPressedDispatcher.addCallback(this, backCallback)
  }

  private fun emitUpdateProgress(percent: Int) {
    runOnUiThread {
      webViewRef?.evaluateJavascript("window.__kafiUpdateProgress?.($percent)", null)
    }
  }

  private fun emitUpdateStatus(status: String) {
    runOnUiThread {
      webViewRef?.evaluateJavascript("window.__kafiUpdateStatus?.('$status')", null)
    }
  }

  private fun launchApkInstaller(apkFile: File) {
    runOnUiThread {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
          val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))
          intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          startActivity(intent)
          emitUpdateStatus("permission_required")
          return@runOnUiThread
        }
        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", apkFile)
        val intent = Intent(Intent.ACTION_VIEW).apply {
          setDataAndType(uri, "application/vnd.android.package-archive")
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        startActivity(intent)
        emitUpdateStatus("installing")
      } catch (_: Throwable) {
        emitUpdateStatus("error")
      }
    }
  }

  inner class KafiBridge {
    /** "top,bottom" in CSS pixels, for a page that loads after the insets were last pushed. */
    @JavascriptInterface
    fun getSafeArea(): String = "\${safeTopDp},\${safeBottomDp}"

    /**
     * Paints the strips behind the transparent status and navigation bars in the page's own
     * background and picks dark or light bar icons to match, so the bars read as part of the app.
     */
    @JavascriptInterface
    fun setSystemBars(color: String, lightBackground: Boolean) {
      runOnUiThread {
        try {
          val parsed = android.graphics.Color.parseColor(color)
          window.decorView.setBackgroundColor(parsed)
          findViewById<View>(android.R.id.content).setBackgroundColor(parsed)
          val bars = WindowCompat.getInsetsController(window, window.decorView)
          bars.isAppearanceLightStatusBars = lightBackground
          bars.isAppearanceLightNavigationBars = lightBackground
        } catch (_: IllegalArgumentException) {
        }
      }
    }

    /** Focus mode: hide the status and navigation bars; a swipe from the edge shows them briefly. */
    @JavascriptInterface
    fun setImmersive(on: Boolean) {
      runOnUiThread {
        val bars = WindowCompat.getInsetsController(window, window.decorView)
        if (on) {
          bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
          bars.hide(WindowInsetsCompat.Type.systemBars())
        } else {
          bars.show(WindowInsetsCompat.Type.systemBars())
        }
      }
    }

    /** Opens Google's sign-in page in the phone's browser; Google refuses sign-in in a WebView. */
    @JavascriptInterface
    fun openExternal(url: String) {
      if (!url.startsWith("https://accounts.google.com/")) return
      runOnUiThread {
        try {
          startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Throwable) {
        }
      }
    }

    /** The kafi://auth link the app was opened with, once; "" when there is none. */
    @JavascriptInterface
    fun takeAuthUrl(): String {
      val url = pendingAuthUrl ?: ""
      pendingAuthUrl = null
      return url
    }

    @JavascriptInterface
    fun setKeepAwake(on: Boolean) {
      runOnUiThread {
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      }
    }

    @JavascriptInterface
    fun setPlaybackActive(on: Boolean, title: String) {
      runOnUiThread { applyPlayback(on, title) }
    }

    @JavascriptInterface
    fun setBackIntercept(enabled: Boolean) {
      runOnUiThread {
        backCallback.isEnabled = enabled
      }
    }

    @JavascriptInterface
    fun installCachedApk() {
      val apkFile = File(cacheDir, "kafi-update.apk")
      if (apkFile.exists()) {
        launchApkInstaller(apkFile)
      } else {
        emitUpdateStatus("error")
      }
    }

    @JavascriptInterface
    fun downloadAndInstallApk(rawUrl: String) {
      Thread {
        try {
          var currentUrl = rawUrl
          var conn: HttpURLConnection? = null
          for (hop in 0 until 6) {
            val c = URL(currentUrl).openConnection() as HttpURLConnection
            c.instanceFollowRedirects = false
            c.connectTimeout = 15000
            c.readTimeout = 30000
            val code = c.responseCode
            if (code in 300..399) {
              val next = c.getHeaderField("Location")
              c.disconnect()
              if (next.isNullOrBlank()) throw IllegalStateException("Empty redirect")
              currentUrl = next
            } else {
              conn = c
              break
            }
          }
          val active = conn ?: throw IllegalStateException("Too many redirects")
          if (active.responseCode !in 200..299) {
            active.disconnect()
            throw IllegalStateException("HTTP \${active.responseCode}")
          }
          val total = active.contentLengthLong
          val tmpFile = File(cacheDir, "kafi-update.apk.part")
          val outFile = File(cacheDir, "kafi-update.apk")
          var downloaded = 0L
          var lastPct = -1
          active.inputStream.use { input ->
            FileOutputStream(tmpFile).use { output ->
              val buf = ByteArray(16384)
              while (true) {
                val read = input.read(buf)
                if (read <= 0) break
                output.write(buf, 0, read)
                downloaded += read
                if (total > 0) {
                  val pct = ((downloaded * 100L) / total).toInt().coerceIn(0, 100)
                  if (pct != lastPct) {
                    lastPct = pct
                    emitUpdateProgress(pct)
                  }
                }
              }
            }
          }
          active.disconnect()
          if (outFile.exists()) outFile.delete()
          if (!tmpFile.renameTo(outFile)) throw IllegalStateException("Rename failed")
          emitUpdateProgress(100)
          launchApkInstaller(outFile)
        } catch (_: Throwable) {
          emitUpdateStatus("error")
        }
      }.start()
    }
  }
}
`;
}

function findMainActivity(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (entry.name === "MainActivity.kt") {
      return full;
    }
  }
  return null;
}

/** Idempotently ensures permissions, FileProvider and the playback service exist in AndroidManifest.xml. */
export function patchAndroidManifest(xml) {
  let next = xml;
  const missing = REQUIRED_PERMISSIONS.filter((perm) => !next.includes(perm));
  if (missing.length > 0) {
    const block = missing.map((perm) => `    <uses-permission android:name="${perm}" />`).join("\n");
    const idx = next.indexOf("<application");
    if (idx === -1) {
      throw new Error("Invalid AndroidManifest.xml: missing <application> tag");
    }
    next = `${next.slice(0, idx)}${block}\n${next.slice(idx)}`;
  }
  if (!next.includes(FILE_PROVIDER_MARKER)) {
    const closeIdx = next.lastIndexOf("</application>");
    if (closeIdx === -1) {
      throw new Error("Invalid AndroidManifest.xml: missing </application> tag");
    }
    next = `${next.slice(0, closeIdx)}${FILE_PROVIDER_XML}\n    ${next.slice(closeIdx)}`;
  }
  if (!next.includes(AUTH_LINK_MARKER)) {
    const activityIdx = next.indexOf('android:name=".MainActivity"');
    const closeIdx = activityIdx === -1 ? -1 : next.indexOf("</activity>", activityIdx);
    if (closeIdx !== -1) {
      next = `${next.slice(0, closeIdx)}${AUTH_LINK_XML.trimStart()}\n        ${next.slice(closeIdx)}`;
    }
  }
  if (!next.includes(PLAYBACK_SERVICE_MARKER)) {
    const closeIdx = next.lastIndexOf("</application>");
    next = `${next.slice(0, closeIdx)}${PLAYBACK_SERVICE_XML}\n    ${next.slice(closeIdx)}`;
  }
  return next;
}

/**
 * Renders PlaybackService.kt: a mediaPlayback foreground service, with an ongoing notification
 * and a partial wake lock, that runs while murottal plays so Android neither freezes nor kills
 * the app once it is in the background.
 */
export function renderPlaybackService(packageLine) {
  return `${packageLine}

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat

class PlaybackService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_PAUSE) {
      val handler = onAction
      if (handler != null) handler("pause") else stopSelf()
      return START_NOT_STICKY
    }
    val title = intent?.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: DEFAULT_TITLE
    val notification = build(this, title)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (_: Throwable) {
      stopSelf()
      return START_NOT_STICKY
    }
    isRunning = true
    if (wakeLock == null) {
      val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
      wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "kafi:murottal").apply {
        setReferenceCounted(false)
        acquire(6 * 60 * 60 * 1000L)
      }
    }
    return START_NOT_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    isRunning = false
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    super.onDestroy()
  }

  companion object {
    const val EXTRA_TITLE = "title"
    private const val ACTION_PAUSE = "com.zuddin.kafi.action.PAUSE_MUROTTAL"

    @Volatile var onAction: ((String) -> Unit)? = null
    private const val CHANNEL_ID = "kafi_playback"
    private const val NOTIFICATION_ID = 7101
    private const val DEFAULT_TITLE = "Murottal"

    @Volatile var isRunning = false
      private set

    fun updateTitle(context: Context, title: String) {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.notify(NOTIFICATION_ID, build(context, title.ifBlank { DEFAULT_TITLE }))
    }

    private fun build(context: Context, title: String): Notification {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL_ID) == null) {
        val channel = NotificationChannel(CHANNEL_ID, "Murottal", NotificationManager.IMPORTANCE_LOW)
        channel.description = "Menjaga murottal tetap berjalan saat Kafi di latar belakang"
        channel.setShowBadge(false)
        manager.createNotificationChannel(channel)
      }
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
      val contentIntent = launch?.let {
        PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      }
      val pauseIntent = PendingIntent.getService(
        context,
        1,
        Intent(context, PlaybackService::class.java).setAction(ACTION_PAUSE),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      return NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(context.applicationInfo.icon)
        .setContentTitle(title)
        .setContentText("Kafi · murottal")
        .setContentIntent(contentIntent)
        .addAction(0, "Jeda", pauseIntent)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setSilent(true)
        .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .build()
    }
  }
}
`;
}

/** Renders UpdateCheckWorker.kt (WorkManager periodic check + local Android notification). */
export function renderUpdateCheckWorker(packageLine) {
  return `${packageLine}

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

class UpdateCheckWorker(
  context: Context,
  params: WorkerParameters
) : Worker(context, params) {

  override fun doWork(): Result {
    return try {
      val conn = URL("https://api.github.com/repos/jafoam/Kafi/releases?per_page=1")
        .openConnection() as HttpURLConnection
      conn.connectTimeout = 15000
      conn.readTimeout = 15000
      conn.setRequestProperty("Accept", "application/vnd.github+json")
      conn.setRequestProperty("User-Agent", "Kafi-Android")
      val code = conn.responseCode
      if (code !in 200..299) {
        conn.disconnect()
        return Result.success()
      }
      val body = conn.inputStream.bufferedReader().use { it.readText() }
      conn.disconnect()

      val releases = JSONArray(body)
      if (releases.length() == 0) return Result.success()
      var latest = releases.getJSONObject(0)
      for (i in 0 until releases.length()) {
        val candidate = releases.getJSONObject(i)
        if (!candidate.optBoolean("draft", false)) {
          latest = candidate
          break
        }
      }

      val assets = latest.optJSONArray("assets") ?: return Result.success()
      var apkUpdatedAt: String? = null
      for (i in 0 until assets.length()) {
        val asset = assets.getJSONObject(i)
        val name = asset.optString("name", "")
        val url = asset.optString("browser_download_url", "")
        if (name.lowercase(Locale.US).endsWith(".apk") && url.isNotEmpty()) {
          apkUpdatedAt = asset.optString("updated_at", "")
          break
        }
      }
      if (apkUpdatedAt.isNullOrBlank()) return Result.success()

      val releaseTag = BuildConfig.APP_RELEASE_TAG.trim()
      if (releaseTag.isNotEmpty()) {
        // A tagged build is current exactly when the newest release is its own tag.
        if (latest.optString("tag_name", "").trim() == releaseTag) return Result.success()
      } else {
        val assetMs = parseIsoUtcMillis(apkUpdatedAt) ?: return Result.success()
        if (assetMs <= BuildConfig.APP_BUILD_TIME_MS + 5 * 60 * 1000L) {
          return Result.success()
        }
      }

      val prefs = applicationContext.getSharedPreferences("kafi_updater", Context.MODE_PRIVATE)
      if (prefs.getString("last_notified_updated_at", null) == apkUpdatedAt) {
        return Result.success()
      }
      prefs.edit().putString("last_notified_updated_at", apkUpdatedAt).apply()

      val tag = latest.optString("tag_name", "").trim()
      showUpdateNotification(tag)
      Result.success()
    } catch (_: Throwable) {
      Result.retry()
    }
  }

  private fun parseIsoUtcMillis(iso: String): Long? {
    val clean = iso.replace(Regex("\\\\.\\\\d+Z$"), "Z")
    val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
    fmt.timeZone = TimeZone.getTimeZone("UTC")
    return try {
      fmt.parse(clean)?.time
    } catch (_: Throwable) {
      null
    }
  }

  private fun showUpdateNotification(tag: String) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val granted = ContextCompat.checkSelfPermission(
        applicationContext,
        Manifest.permission.POST_NOTIFICATIONS
      ) == PackageManager.PERMISSION_GRANTED
      if (!granted) return
    }

    val channelId = "kafi_updates"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val channel = NotificationChannel(
        channelId,
        "Pembaruan Kafi",
        NotificationManager.IMPORTANCE_DEFAULT
      ).apply {
        description = "Notifikasi saat versi baru Kafi tersedia"
      }
      manager.createNotificationChannel(channel)
    }

    val launchIntent = Intent(applicationContext, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pendingIntent = PendingIntent.getActivity(
      applicationContext,
      7001,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val title = if (tag.isNotEmpty()) {
      "Pembaruan Kafi $tag tersedia"
    } else {
      "Pembaruan Kafi tersedia"
    }

    val notification = NotificationCompat.Builder(applicationContext, channelId)
      .setSmallIcon(applicationContext.applicationInfo.icon)
      .setContentTitle(title)
      .setContentText("Ketuk untuk mengunduh dan memasang langsung di aplikasi.")
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setAutoCancel(true)
      .setContentIntent(pendingIntent)
      .build()

    NotificationManagerCompat.from(applicationContext).notify(7001, notification)
  }
}
`;
}

/** Idempotently adds WorkManager dependency and APP_BUILD_TIME_MS BuildConfig field to app/build.gradle.kts. */
export function patchAppBuildGradle(
  gradle,
  buildTimeMs = Date.now(),
  releaseTag = process.env.KAFI_RELEASE_TAG ?? "",
) {
  let next = gradle;
  if (!next.includes("androidx.work:work-runtime")) {
    const depIdx = next.indexOf("dependencies {");
    if (depIdx === -1) throw new Error("Invalid build.gradle.kts: missing dependencies block");
    const insertAt = depIdx + "dependencies {".length;
    next = `${next.slice(0, insertAt)}\n    ${WORK_RUNTIME_DEP}${next.slice(insertAt)}`;
  }
  const fieldLine = `buildConfigField("long", "APP_BUILD_TIME_MS", "${buildTimeMs}L")`;
  if (next.includes("APP_BUILD_TIME_MS")) {
    next = next.replace(/buildConfigField\("long",\s*"APP_BUILD_TIME_MS",\s*"\d+L"\)/, fieldLine);
  } else {
    const cfgIdx = next.indexOf("defaultConfig {");
    if (cfgIdx === -1) throw new Error("Invalid build.gradle.kts: missing defaultConfig block");
    const insertAt = cfgIdx + "defaultConfig {".length;
    next = `${next.slice(0, insertAt)}\n        ${fieldLine}${next.slice(insertAt)}`;
  }
  const safeTag = String(releaseTag).replace(/[^A-Za-z0-9._-]/g, "");
  const tagLine = `buildConfigField("String", "APP_RELEASE_TAG", "\\"${safeTag}\\"")`;
  if (next.includes("APP_RELEASE_TAG")) {
    next = next.replace(/buildConfigField\("String",\s*"APP_RELEASE_TAG",\s*"[^\n]*"\)/, tagLine);
  } else {
    const cfgIdx = next.indexOf("defaultConfig {");
    if (cfgIdx === -1) throw new Error("Invalid build.gradle.kts: missing defaultConfig block");
    const insertAt = cfgIdx + "defaultConfig {".length;
    next = `${next.slice(0, insertAt)}\n        ${tagLine}${next.slice(insertAt)}`;
  }
  return next;
}

/** Idempotently appends R8 keep rules for WorkManager, Room, Startup, and KafiBridge to proguard-rules.pro. */
export function patchProguardRules(rules) {
  if (rules.includes(PROGUARD_MARKER)) return rules;
  return `${rules.trimEnd()}\n${PROGUARD_RULES}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const manifestPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_MANIFEST;
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`AndroidManifest.xml not found at ${manifestPath}. Run "npm run android:init" first.`);
  }
  const original = fs.readFileSync(manifestPath, "utf8");
  const updated = patchAndroidManifest(original);
  if (updated !== original) {
    fs.writeFileSync(manifestPath, updated, "utf8");
    console.log(`Patched permissions & FileProvider in ${manifestPath}`);
  } else {
    console.log(`Permissions & FileProvider already present in ${manifestPath}`);
  }

  const filePathsDir = path.join(path.dirname(manifestPath), "res", "xml");
  fs.mkdirSync(filePathsDir, { recursive: true });
  fs.writeFileSync(path.join(filePathsDir, "file_paths.xml"), FILE_PATHS_XML, "utf8");

  const appDir = path.resolve(path.dirname(manifestPath), "../..");
  const gradlePath = path.join(appDir, "build.gradle.kts");
  if (fs.existsSync(gradlePath)) {
    const gradleOrig = fs.readFileSync(gradlePath, "utf8");
    const gradleNext = patchAppBuildGradle(gradleOrig);
    if (gradleNext !== gradleOrig) {
      fs.writeFileSync(gradlePath, gradleNext, "utf8");
      console.log(`Patched WorkManager & APP_BUILD_TIME_MS in ${gradlePath}`);
    }
  }

  const proguardPath = path.join(appDir, "proguard-rules.pro");
  if (fs.existsSync(proguardPath)) {
    const proOrig = fs.readFileSync(proguardPath, "utf8");
    const proNext = patchProguardRules(proOrig);
    if (proNext !== proOrig) {
      fs.writeFileSync(proguardPath, proNext, "utf8");
      console.log(`Patched R8 keep rules in ${proguardPath}`);
    }
  }

  const activityPath = findMainActivity(path.join(path.dirname(manifestPath), "java"));
  if (!activityPath) throw new Error("MainActivity.kt not found next to the manifest");
  const activity = fs.readFileSync(activityPath, "utf8");
  const patched = patchMainActivity(activity);
  if (patched !== activity) {
    fs.writeFileSync(activityPath, patched, "utf8");
    console.log(`Patched MainActivity bridge in ${activityPath}`);
  }

  const pkg = patched.match(/^package\s+[\w.]+/m);
  if (pkg) {
    const workerPath = path.join(path.dirname(activityPath), "UpdateCheckWorker.kt");
    fs.writeFileSync(workerPath, renderUpdateCheckWorker(pkg[0]), "utf8");
    console.log(`Wrote UpdateCheckWorker in ${workerPath}`);
    const servicePath = path.join(path.dirname(activityPath), "PlaybackService.kt");
    fs.writeFileSync(servicePath, renderPlaybackService(pkg[0]), "utf8");
    console.log(`Wrote PlaybackService in ${servicePath}`);
  }
}
