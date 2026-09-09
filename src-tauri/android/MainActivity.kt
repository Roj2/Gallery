package com.roji.gallery

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.Settings
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    requestAllFilesAccess()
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
