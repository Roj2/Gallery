package com.roji.gallery

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.Settings
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  private var webView: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    requestAllFilesAccess()
  }

  // Edge to edge hands the webview the whole screen, system bars included, so the web layer
  // has to know how much of its own top and bottom is unusable. CSS env(safe-area-inset-*)
  // is not enough on its own here: a webview only fills it from the display cutout, so a
  // phone whose status bar is a plain bar reports zero and the toolbar ends up under it.
  // These land as --inset-* custom properties, which index.css maxes with env().
  override fun onWebViewCreate(webView: WebView) {
    this.webView = webView
    val density = resources.displayMetrics.density
    ViewCompat.setOnApplyWindowInsetsListener(webView) { _, windowInsets ->
      val i = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      // Rounded up, so a fractional density never leaves the bar a pixel of the toolbar.
      val css = { px: Int -> "${kotlin.math.ceil(px / density).toInt()}px" }
      webView.evaluateJavascript(
        """
        (function(s){
          s.setProperty('--inset-top', '${css(i.top)}');
          s.setProperty('--inset-bottom', '${css(i.bottom)}');
          s.setProperty('--inset-left', '${css(i.left)}');
          s.setProperty('--inset-right', '${css(i.right)}');
        })(document.documentElement.style)
        """.trimIndent(),
        null,
      )
      // Passed through rather than consumed, so nothing downstream loses its insets.
      windowInsets
    }
  }

  // Insets are dispatched during layout, which on a cold start can land before the page that
  // holds the custom properties exists. Re-asking once the window is actually in front of the
  // user re-runs the listener against the loaded document, and covers coming back from the
  // Settings screen the storage permission sends people to.
  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) webView?.let { ViewCompat.requestApplyInsets(it) }
  }

  // Gallery addresses photos by absolute path everywhere -- listing, renaming, trashing and
  // writing an annotated copy back over the original. On Android 11+ only "All files access"
  // permits that; scoped storage would need every one of those paths rewritten to content://
  // URIs. It is a Settings screen rather than an inline dialog, so it can only be offered.
  // Fired once per launch on purpose: doing this from onResume would re-open Settings every
  // time the user came back from declining it.
  private fun requestAllFilesAccess() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
    if (Environment.isExternalStorageManager()) return
    val perApp = Intent(
      Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
      Uri.parse("package:$packageName"),
    )
    // Some OEM builds ship no per-app screen; the global list is the documented fallback.
    runCatching { startActivity(perApp) }.recoverCatching {
      startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION))
    }
  }
}
