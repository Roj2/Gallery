package com.roji.gallery

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.Settings
import android.view.ViewGroup.MarginLayoutParams
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  private var webView: WebView? = null
  @Volatile private var insetsCss = ""

  // Pushing the insets with evaluateJavascript races the page load: if Android reports them
  // (and the window gains focus) before the document exists, the values land on a blank page
  // and the toolbars end up under the status bar. src/platform/insets.ts reads this on startup too, so
  // the page always gets the latest values no matter which side was first.
  private inner class InsetsBridge {
    @JavascriptInterface fun get(): String = insetsCss

    // Edge to edge leaves the status bar icons in whatever style the system theme picked, so
    // a light Gallery on a dark phone had white icons on a white bar. The page owns the theme
    // (it can differ from the system's), so it says which style it needs.
    @JavascriptInterface fun setLightBars(light: Boolean) = runOnUiThread {
      WindowCompat.getInsetsController(window, window.decorView).run {
        isAppearanceLightStatusBars = light
        isAppearanceLightNavigationBars = light
      }
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    onBackPressedDispatcher.addCallback(this, backCallback)
    requestAllFilesAccess()
  }

  // TauriActivity turns off Wry's own back handling, and nothing replaces it -- so a back
  // press or the swipe-from-the-edge gesture went straight to the default and finished the
  // activity, quitting the app from wherever the user was instead of stepping back out of
  // the photo. The web layer owns the navigation stack, so it decides: __galleryBack closes
  // whatever is open and answers true, and only when it has nothing left to close does the
  // press fall through to Android and leave the app.
  private val backCallback = object : OnBackPressedCallback(true) {
    override fun handleOnBackPressed() {
      val wv = webView
      if (wv == null) return passThrough()
      wv.evaluateJavascript("window.__galleryBack ? window.__galleryBack() : false") { handled ->
        if (handled != "true") passThrough()
      }
    }

    // Re-dispatched rather than finish()ed: back out of the launcher activity is supposed to
    // send the task to the background, and killing it instead would make every return to
    // Gallery a cold start. Disabled around the call so it does not answer its own press.
    private fun passThrough() {
      isEnabled = false
      onBackPressedDispatcher.onBackPressed()
      isEnabled = true
    }
  }

  // The newest callback wins, and Tauri's AppPlugin adds one after onCreate that steps back
  // through the web view's history instead of asking the page. Gallery has no history today, so
  // it falls through to ours, but one stray entry would make back ignore an open sheet or the
  // editor -- which is how it broke in Clicker. Adding ours again puts it in front.
  private fun answerBackFirst() {
    backCallback.remove()
    onBackPressedDispatcher.addCallback(this, backCallback)
  }

  // Edge to edge hands the webview the whole screen, system bars included, so the web layer
  // has to know how much of its own top and bottom is unusable. CSS env(safe-area-inset-*)
  // is not enough on its own here: a webview only fills it from the display cutout, so a
  // phone whose status bar is a plain bar reports zero and the toolbar ends up under it.
  // These land as --inset-* custom properties, which index.css maxes with env().
  //
  // The keyboard is the other half. An edge-to-edge window is not resized for it, so the page
  // kept its full height and the keyboard simply covered the bottom of it -- the rename field,
  // the editor's text box. Shrinking the webview by the keyboard's height makes 100% / 100dvh
  // the part that is really visible; the bottom inset drops to 0 meanwhile, because the
  // keyboard now sits where the navigation bar was.
  override fun onWebViewCreate(webView: WebView) {
    this.webView = webView
    webView.addJavascriptInterface(InsetsBridge(), "GalleryInsets")
    val density = resources.displayMetrics.density
    ViewCompat.setOnApplyWindowInsetsListener(webView) { _, windowInsets ->
      val i = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      val keyboard = windowInsets.getInsets(WindowInsetsCompat.Type.ime()).bottom
      (webView.layoutParams as? MarginLayoutParams)?.let { lp ->
        if (lp.bottomMargin != keyboard) {
          lp.bottomMargin = keyboard
          webView.layoutParams = lp
        }
      }
      // Rounded up, so a fractional density never leaves the bar a pixel of the toolbar.
      val css = { px: Int -> "${kotlin.math.ceil(px / density).toInt()}px" }
      insetsCss = "--inset-top:${css(i.top)};--inset-bottom:${if (keyboard > 0) "0px" else css(i.bottom)};" +
        "--inset-left:${css(i.left)};--inset-right:${css(i.right)}"
      webView.evaluateJavascript("window.__galleryInsets && window.__galleryInsets('$insetsCss')", null)
      // Newer webviews subtract the keyboard themselves as well, which would count it twice.
      WindowInsetsCompat.Builder(windowInsets).setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE).build()
    }
  }

  // Insets are dispatched during layout, which on a cold start can land before the page that
  // holds the custom properties exists. Re-asking once the window is actually in front of the
  // user re-runs the listener against the loaded document, and covers coming back from the
  // Settings screen the storage permission sends people to.
  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (!hasFocus) return
    webView?.let { ViewCompat.requestApplyInsets(it) }
    answerBackFirst()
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
