package com.asbuildo.app

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.view.WindowManager
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors
import org.json.JSONObject

class MainActivity : TauriActivity() {
  override val handleBackNavigation: Boolean = true
  private var androidBridge: AsbuildoAndroidBridge? = null
  private var appWebView: WebView? = null
  private var backPressPending = false
  private var wasImeVisible: Boolean = false
  private var latestTopPx: Int = 0
  private var latestBottomPx: Int = 0
  private var latestLeftPx: Int = 0
  private var latestRightPx: Int = 0
  private data class BlePermissionRequest(
    val permissions: Array<String>,
    val callback: (Map<String, Boolean>) -> Unit
  )

  private data class CreateDocumentRequest(
    val requestId: String,
    val safeName: String,
    val mimeType: String,
    val bytes: ByteArray,
    val share: Boolean,
    val callback: (JSONObject) -> Unit
  )

  private val blePermissionQueue = ArrayDeque<BlePermissionRequest>()
  private var activeBlePermissionRequest: BlePermissionRequest? = null
  private lateinit var blePermLauncher: ActivityResultLauncher<Array<String>>

  private val createDocQueue = ArrayDeque<CreateDocumentRequest>()
  private var activeCreateDocRequest: CreateDocumentRequest? = null
  private lateinit var createDocLauncher: ActivityResultLauncher<Intent>
  private val exportIoExecutor = Executors.newSingleThreadExecutor()

  override fun onCreate(savedInstanceState: Bundle?) {
    blePermLauncher =
      registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        completeBlePermissionRequest(result)
      }
    createDocLauncher =
      registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        completeCreateDocumentRequest(result.resultCode, result.data?.data)
      }
    applyImmersiveFullscreen()
    applySavedNativeTheme()
    super.onCreate(savedInstanceState)
    applyImmersiveFullscreen()
    applySavedNativeTheme()
    wireWindowInsets()
    sweepStaleCameraTempFiles(minAgeMs = 0L)
  }

  fun sweepStaleCameraTempFiles(minAgeMs: Long = 300_000L) {
    runCatching {
      val extPics = getExternalFilesDir(Environment.DIRECTORY_PICTURES) ?: return
      if (!extPics.exists()) return
      val cutoff = System.currentTimeMillis() - minAgeMs.coerceAtLeast(0L)
      extPics.listFiles()?.forEach { child ->
        if (
          child.isFile &&
            child.name.startsWith("JPEG_") &&
            (minAgeMs <= 0L || child.lastModified() <= cutoff)
        ) {
          runCatching { child.delete() }
        }
      }
    }
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    applySavedNativeTheme()
  }

  private fun isSystemNightMode(): Boolean {
    return (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
      Configuration.UI_MODE_NIGHT_YES
  }

  /**
   * Lê a preferência de tema persistida em SharedPreferences (com fallback de migração única
   * em kv_store.json para quem atualizou da v2.2.3) para evitar flash escuro → claro na abertura.
   */
  fun readSavedThemePreference(): Pair<String, Boolean> {
    val prefs = getSharedPreferences("asbuildo_ui_prefs", Context.MODE_PRIVATE)
    var savedMode = prefs.getString("theme_mode", null)
    var sunMode = prefs.getBoolean("sun_mode", false)
    if (savedMode == null) {
      runCatching {
        val kvFile = File(filesDir, "kv_store.json")
        if (kvFile.isFile) {
          val obj = JSONObject(kvFile.readText(Charsets.UTF_8))
          val kvMode = obj.optString("asbuildo_theme_mode_v1", "")
          val kvSun = obj.optString("asbuildo_sun_mode_v1", "") == "1"
          sunMode = kvSun
          savedMode =
            when (kvMode) {
              "system", "light", "dark" -> kvMode
              else -> if (kvSun) "light" else "dark"
            }
          prefs
            .edit()
            .putString("theme_mode", savedMode)
            .putBoolean("sun_mode", sunMode)
            .apply()
        }
      }
    }
    val mode =
      when (savedMode) {
        "system", "light", "dark" -> savedMode!!
        else -> if (sunMode) "light" else "dark"
      }
    return Pair(mode, sunMode)
  }

  fun saveAndApplyThemePreference(mode: String?, sunMode: Boolean) {
    val cleanMode =
      when (mode) {
        "system", "light", "dark" -> mode
        else -> if (sunMode) "light" else "dark"
      }
    getSharedPreferences("asbuildo_ui_prefs", Context.MODE_PRIVATE)
      .edit()
      .putString("theme_mode", cleanMode)
      .putBoolean("sun_mode", sunMode)
      .apply()
    applyNativeThemeChrome(cleanMode, sunMode)
  }

  fun applySavedNativeTheme() {
    val (mode, sunMode) = readSavedThemePreference()
    applyNativeThemeChrome(mode, sunMode)
  }

  fun applyNativeThemeChrome(mode: String, sunMode: Boolean) {
    val effectiveLight =
      sunMode ||
        mode == "light" ||
        (mode == "system" && !isSystemNightMode())
    val bgHex =
      when {
        sunMode -> "#FFFFFF"
        effectiveLight -> "#F8FAFC"
        else -> "#0F1419"
      }
    val bgColor = Color.parseColor(bgHex)
    window.decorView.setBackgroundColor(bgColor)
    appWebView?.setBackgroundColor(bgColor)
    val controller = WindowInsetsControllerCompat(window, window.decorView)
    controller.isAppearanceLightStatusBars = effectiveLight
    controller.isAppearanceLightNavigationBars = effectiveLight
  }

  private val shellBackCallback = object : OnBackPressedCallback(true) {
    override fun handleOnBackPressed() {
      val webView = appWebView ?: return delegateBackPress()
      if (backPressPending) return
      backPressPending = true
      webView.evaluateJavascript(
        "!window.dispatchEvent(new Event('asbuildo:android-back', { cancelable: true }))"
      ) { consumed ->
        backPressPending = false
        if (appWebView === webView && !isFinishing && !isDestroyed && consumed != "true") {
          delegateBackPress()
        }
      }
    }

    private fun delegateBackPress() {
      isEnabled = false
      try {
        onBackPressedDispatcher.onBackPressed()
      } finally {
        isEnabled = true
      }
    }
  }

  fun requestBlePermissionsQueued(
    perms: Array<String>,
    callback: (Map<String, Boolean>) -> Unit
  ) {
    runOnUiThread {
      if (isFinishing || isDestroyed) {
        callback(emptyMap())
        return@runOnUiThread
      }
      blePermissionQueue.addLast(BlePermissionRequest(perms, callback))
      launchNextBlePermissionRequest()
    }
  }

  private fun launchNextBlePermissionRequest() {
    if (activeBlePermissionRequest != null || isFinishing || isDestroyed) return
    val request = blePermissionQueue.removeFirstOrNull() ?: return
    activeBlePermissionRequest = request
    try {
      blePermLauncher.launch(request.permissions)
    } catch (_: RuntimeException) {
      completeBlePermissionRequest(emptyMap())
    }
  }

  private fun completeBlePermissionRequest(result: Map<String, Boolean>) {
    val request = activeBlePermissionRequest ?: return
    activeBlePermissionRequest = null
    try {
      request.callback(result)
    } finally {
      launchNextBlePermissionRequest()
    }
  }

  fun requestCreateDocumentExport(
    requestId: String,
    safeName: String,
    mimeType: String,
    bytes: ByteArray,
    share: Boolean,
    callback: (JSONObject) -> Unit
  ) {
    runOnUiThread {
      if (isFinishing || isDestroyed) {
        callback(
          JSONObject()
            .put("ok", false)
            .put("error", "Atividade encerrada antes de abrir o seletor de documentos.")
        )
        return@runOnUiThread
      }
      createDocQueue.addLast(
        CreateDocumentRequest(requestId, safeName, mimeType, bytes, share, callback)
      )
      launchNextCreateDocumentRequest()
    }
  }

  private fun launchNextCreateDocumentRequest() {
    if (activeCreateDocRequest != null || isFinishing || isDestroyed) return
    val request = createDocQueue.removeFirstOrNull() ?: return
    activeCreateDocRequest = request
    try {
      val intent =
        Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
          addCategory(Intent.CATEGORY_OPENABLE)
          type = request.mimeType
          putExtra(Intent.EXTRA_TITLE, request.safeName)
        }
      createDocLauncher.launch(intent)
    } catch (t: Throwable) {
      activeCreateDocRequest = null
      try {
        request.callback(
          JSONObject()
            .put("ok", false)
            .put("error", "Seletor de documentos indisponível neste aparelho: ${t.message}")
        )
      } finally {
        launchNextCreateDocumentRequest()
      }
    }
  }

  private fun queryDocumentDisplayName(uri: Uri, fallback: String): String {
    return try {
      contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
        if (c.moveToFirst()) {
          val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          if (idx >= 0) {
            val name = c.getString(idx)?.trim()
            if (!name.isNullOrEmpty()) return name
          }
        }
        fallback
      } ?: fallback
    } catch (_: Throwable) {
      fallback
    }
  }

  private fun completeCreateDocumentRequest(resultCode: Int, uri: Uri?) {
    val request = activeCreateDocRequest ?: return
    activeCreateDocRequest = null
    if (resultCode != Activity.RESULT_OK || uri == null) {
      try {
        request.callback(JSONObject().put("ok", false).put("cancelled", true))
      } finally {
        launchNextCreateDocumentRequest()
      }
      return
    }
    exportIoExecutor.execute {
      val outcome =
        try {
          val out =
            contentResolver.openOutputStream(uri, "wt")
              ?: contentResolver.openOutputStream(uri)
              ?: throw IOException("Android não abriu o documento escolhido para gravação.")
          out.use { stream ->
            stream.write(request.bytes)
            stream.flush()
          }
          contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
            val statSize = pfd.statSize
            if (statSize >= 0L && statSize != request.bytes.size.toLong()) {
              throw IOException("Tamanho gravado no documento difere do esperado.")
            }
          } ?: throw IOException("Documento gravado não pôde ser confirmado pelo provedor.")

          val displayName = queryDocumentDisplayName(uri, request.safeName)
          if (request.share) {
            runOnUiThread {
              if (!isFinishing && !isDestroyed) {
                runCatching {
                  val shareIntent =
                    Intent(Intent.ACTION_SEND).apply {
                      type = request.mimeType
                      putExtra(Intent.EXTRA_STREAM, uri)
                      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                  startActivity(Intent.createChooser(shareIntent, displayName))
                }
              }
            }
          }
          JSONObject()
            .put("ok", true)
            .put("path", displayName)
            .put("uri", uri.toString())
        } catch (t: Throwable) {
          runCatching { DocumentsContract.deleteDocument(contentResolver, uri) }
          JSONObject()
            .put("ok", false)
            .put("error", "Falha ao gravar no destino selecionado: ${t.message}")
        }
      try {
        request.callback(outcome)
      } finally {
        runOnUiThread { launchNextCreateDocumentRequest() }
      }
    }
  }

  override fun onPause() {
    backPressPending = false
    super.onPause()
  }

  override fun onResume() {
    backPressPending = false
    super.onResume()
    if (!wasImeVisible) {
      applyImmersiveFullscreen()
    }
    ViewCompat.requestApplyInsets(window.decorView)
    sweepStaleCameraTempFiles(minAgeMs = 300_000L)
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) {
      if (!wasImeVisible) {
        applyImmersiveFullscreen()
      }
      ViewCompat.requestApplyInsets(window.decorView)
    }
  }

  fun applyImmersiveFullscreen() {
    WindowCompat.setDecorFitsSystemWindows(window, false)
    @Suppress("DEPRECATION")
    window.statusBarColor = Color.TRANSPARENT
    @Suppress("DEPRECATION")
    window.navigationBarColor = Color.TRANSPARENT

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      window.attributes = window.attributes.apply {
        layoutInDisplayCutoutMode =
          WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
      }
    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      window.attributes = window.attributes.apply {
        layoutInDisplayCutoutMode =
          WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
      }
    }

    val controller = WindowInsetsControllerCompat(window, window.decorView)
    controller.systemBarsBehavior =
      WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    controller.hide(WindowInsetsCompat.Type.systemBars())
  }

  private fun wireWindowInsets() {
    ViewCompat.setOnApplyWindowInsetsListener(window.decorView) { _, insets ->
      val cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
      val sysBars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
      val imeVisible = insets.isVisible(WindowInsetsCompat.Type.ime())
      val density = resources.displayMetrics.density.coerceAtLeast(1f)

      latestTopPx = maxOf(cutout.top, sysBars.top)
      latestBottomPx = if (imeVisible) 0 else maxOf(cutout.bottom, sysBars.bottom)
      latestLeftPx = maxOf(cutout.left, sysBars.left)
      latestRightPx = maxOf(cutout.right, sysBars.right)

      appWebView?.setPadding(0, 0, 0, ime.bottom)

      if (wasImeVisible && !imeVisible) {
        window.decorView.post { applyImmersiveFullscreen() }
      }
      wasImeVisible = imeVisible

      androidBridge?.updateSafeInsets(
        latestTopPx,
        latestBottomPx,
        latestLeftPx,
        latestRightPx,
        density
      )
      WindowInsetsCompat.CONSUMED
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    appWebView = webView
    shellBackCallback.remove()
    onBackPressedDispatcher.addCallback(this, shellBackCallback)
    applySavedNativeTheme()
    val bridge = AsbuildoAndroidBridge(this, webView)
    bridge.updateSafeInsets(
      latestTopPx,
      latestBottomPx,
      latestLeftPx,
      latestRightPx,
      resources.displayMetrics.density.coerceAtLeast(1f)
    )
    androidBridge = bridge
    webView.addJavascriptInterface(bridge, "__ASBUILDO_ANDROID__")
    ViewCompat.requestApplyInsets(window.decorView)
  }

  override fun onDestroy() {
    activeBlePermissionRequest = null
    blePermissionQueue.clear()
    activeCreateDocRequest = null
    createDocQueue.clear()
    exportIoExecutor.shutdownNow()
    androidBridge?.onHostDestroy()
    androidBridge = null
    appWebView = null
    super.onDestroy()
  }
}
