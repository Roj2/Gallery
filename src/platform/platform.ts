import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export type PlatformInfo = { os: string; storage_granted: boolean };

export const platformInfo = () => invoke<PlatformInfo>("platform_info");

export function usePlatform() {
  const [info, setInfo] = useState<PlatformInfo | null>(null);

  // Not 0: a release build gets here within 200ms of loading, and the first probe must run.
  const lastRun = useRef(-Infinity);
  const refresh = useCallback(() => {
    // Returning from Settings fires visibilitychange and focus back to back; without this
    // both would probe, and on Android that probe is a filesystem syscall.
    if (performance.now() - lastRun.current < 200) return;
    lastRun.current = performance.now();
    platformInfo()
      .then(setInfo)
      .catch(() => setInfo({ os: "unknown", storage_granted: true }));
  }, []);

  useEffect(() => {
    refresh();
    // "All files access" is granted on a Settings screen outside the app, so the only signal
    // that it happened is the user coming back to us. Both events are kept because neither
    // is guaranteed on its own across WebView versions.
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  return {
    isAndroid: info?.os === "android",
    isWindows: info?.os === "windows",
    // Treat the pre-load state as granted so the permission screen never flashes on desktop.
    storageGranted: info?.storage_granted ?? true,
    refresh,
  };
}
