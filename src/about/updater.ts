import { useCallback, useEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { check } from "@tauri-apps/plugin-updater";
import { saveWindow } from "../platform/api";
import { askConfirm, showError, showMessage } from "../ui/dialogs";
import { newerApk } from "./release";

type Update = {
  version: string;
  ask: { body: string; action: string };
  install: (onProgress: (percent: number) => void) => Promise<void>;
};
export type FindUpdate = () => Promise<Update | null>;

// A dev build always looks outdated and must not replace the installed app, so it only checks
// when the updater itself is being tested.
const canUpdate = !import.meta.env.DEV || !!import.meta.env.VITE_TEST_UPDATES;

export const findWindowsUpdate: FindUpdate = async () => {
  const found = await check();
  return (
    found && {
      version: found.version,
      ask: {
        body: `You have ${found.currentVersion}. Gallery closes to install the update, then opens again. Your photos, favourites and Trash stay as they are.`,
        action: "Update",
      },
      install: async (onProgress) => {
        let total = 0;
        let got = 0;
        onProgress(0);
        await found.download((e) => {
          if (e.event === "Started") total = e.data.contentLength ?? 0;
          else if (e.event === "Progress") {
            got += e.data.chunkLength;
            if (total) onProgress(Math.min(100, Math.round((got / total) * 100)));
          }
        });
        await saveWindow();
        // This does not return: the installer closes the app and starts it again.
        await found.install();
      },
    }
  );
};

// Tauri's updater has no Android version. The browser downloads the APK and Android installs it,
// so Gallery does not need permission to install apps.
export const findAndroidUpdate: FindUpdate = async () => {
  const r = await fetch("https://api.github.com/repos/Roj2/gallery/releases/latest");
  if (!r.ok) throw new Error(`GitHub answered with ${r.status}`);
  const current = await getVersion();
  const apk = newerApk(await r.json(), current);
  return (
    apk && {
      version: apk.version,
      ask: {
        body: `You have ${current}. Your browser downloads the new version: when it's done, tap Open, then Install. If it says the file might be harmful, tap Download anyway. Your photos, favourites and Trash stay as they are.`,
        action: "Download",
      },
      // In the in-app browser: a plain link could open the GitHub app, which is no help here.
      install: () => openUrl(apk.url, "inAppBrowser"),
    }
  );
};

export function useUpdater(find: FindUpdate | null) {
  const [update, setUpdate] = useState<Update | null>(null);
  // Percent downloaded, or null when nothing is.
  const [progress, setProgress] = useState<number | null>(null);
  const busy = useRef(false);

  const install = useCallback(async (u: Update) => {
    if (busy.current) return;
    if (!(await askConfirm({ title: `Update to Gallery ${u.version}?`, ...u.ask }))) return;
    busy.current = true;
    try {
      await u.install(setProgress);
    } catch (err) {
      showError("The update didn't install", err);
    } finally {
      busy.current = false;
      setProgress(null);
    }
  }, []);

  useEffect(() => {
    if (!find || !canUpdate) return;
    // Being offline is no reason to bother anyone at launch; About has a check that answers.
    find().then(setUpdate, (err) => console.warn("update check failed", err));
  }, [find]);

  const checkNow = useCallback(async () => {
    if (!find) return;
    if (!canUpdate) return showMessage("Updates are off", "This is a development build.");
    try {
      const found = await find();
      setUpdate(found);
      // Not awaited: the check is over, and what follows waits for an answer.
      if (found) install(found);
      else showMessage("Gallery is up to date", "You have the latest version.");
    } catch (err) {
      showError("Couldn't check for updates", err);
    }
  }, [find, install]);

  return { update, progress, install, checkNow };
}
