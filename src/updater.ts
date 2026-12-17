import { useCallback, useEffect, useRef, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { askConfirm, showError, showMessage } from "./dialogs";

// A dev build always looks outdated and must not replace the installed app, so it only checks
// when the updater itself is being tested.
const canUpdate = !import.meta.env.DEV || !!import.meta.env.VITE_TEST_UPDATES;

// Windows only: updates come from GitHub Releases, and Android installs APKs its own way.
export function useUpdater(enabled: boolean) {
  const [update, setUpdate] = useState<Update | null>(null);
  // Percent downloaded, or null when nothing is.
  const [progress, setProgress] = useState<number | null>(null);
  const busy = useRef(false);

  const install = useCallback(async (u: Update) => {
    if (busy.current) return;
    const ok = await askConfirm({
      title: `Update to Gallery ${u.version}?`,
      body: `You have ${u.currentVersion}. Gallery closes to install the update, then opens again. Your photos, favourites and Trash stay as they are.`,
      action: "Update",
    });
    if (!ok) return;
    busy.current = true;
    let total = 0;
    let got = 0;
    setProgress(0);
    try {
      // On Windows this does not return: the installer closes the app and starts it again.
      await u.downloadAndInstall((e) => {
        if (e.event === "Started") total = e.data.contentLength ?? 0;
        else if (e.event === "Progress") {
          got += e.data.chunkLength;
          if (total) setProgress(Math.min(100, Math.round((got / total) * 100)));
        }
      });
    } catch (err) {
      showError("The update didn't install", err);
    } finally {
      busy.current = false;
      setProgress(null);
    }
  }, []);

  useEffect(() => {
    if (!enabled || !canUpdate) return;
    // Being offline is no reason to bother anyone at launch; About has a check that answers.
    check().then(setUpdate, (err) => console.warn("update check failed", err));
  }, [enabled]);

  const checkNow = useCallback(async () => {
    if (!canUpdate) return showMessage("Updates are off", "This is a development build.");
    try {
      const found = await check();
      setUpdate(found);
      if (found) await install(found);
      else showMessage("Gallery is up to date", "You have the latest version.");
    } catch (err) {
      showError("Couldn't check for updates", err);
    }
  }, [install]);

  return { update, progress, install, checkNow };
}
