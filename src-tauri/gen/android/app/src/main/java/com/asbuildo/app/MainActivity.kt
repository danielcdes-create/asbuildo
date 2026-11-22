package com.asbuildo.app

import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.webkit.WebView
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.util.concurrent.ConcurrentLinkedQueue

class MainActivity : TauriActivity() {
  override val handleBackNavigation: Boolean = true
  private var androidBridge: AsbuildoAndroidBridge? = null
  private var appWebView: WebView? = null
  private var wasImeVisible: Boolean = false
  private var latestTopPx: Int = 0
  private var latestBottomPx: Int = 0
  private var latestLeftPx: Int = 0
  private var latestRightPx: Int = 0
  private val blePermCallbacks = ConcurrentLinkedQueue<(Map<String, Boolean>) -> Unit>()
  private lateinit var blePermLauncher: ActivityResultLauncher<Array<String>>

  override fun onCreate(savedInstanceState: Bundle?) {
    blePermLauncher =
      registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        val cb = blePermCallbacks.poll()
        cb?.invoke(result)
      }
    applyImmersiveFullscreen()
    super.onCreate(savedInstanceState)
    applyImmersiveFullscreen()
    wireWindowInsets()
  }

  fun requestBlePermissionsQueued(
    perms: Array<String>,
    callback: (Map<String, Boolean>) -> Unit
  ) {
    blePermCallbacks.add(callback)
    blePermLauncher.launch(perms)
  }

  override fun onResume() {
    super.onResume()
    applyImmersiveFullscreen()
    ViewCompat.requestApplyInsets(window.decorView)
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) {
      applyImmersiveFullscreen()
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
    webView.setBackgroundColor(Color.parseColor("#0F1419"))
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
    androidBridge?.onHostDestroy()
    androidBridge = null
    appWebView = null
    super.onDestroy()
  }
}
