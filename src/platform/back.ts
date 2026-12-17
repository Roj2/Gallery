import { useEffect, useRef } from "react";

/** Returns true when the handler consumed the back request. */
type BackHandler = () => boolean;

const handlers: { current: BackHandler }[] = [];

/**
 * Registers a handler for "go back": the toolbar button on both platforms, and Android's
 * back gesture. Innermost mount wins, so an overlay closes itself before the screen under
 * it reacts.
 */
export function useBackHandler(fn: BackHandler) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    handlers.push(ref);
    return () => {
      const i = handlers.indexOf(ref);
      if (i >= 0) handlers.splice(i, 1);
    };
  }, []);
}

export function requestBack(): boolean {
  for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i].current()) return true;
  return false;
}

declare global {
  interface Window {
    __galleryBack?: () => boolean;
  }
}

// MainActivity calls this from its OnBackPressedCallback and finishes the activity only when
// it answers false -- Tauri leaves the back gesture unhandled, so without it every back press
// on Android quit the app from wherever you were.
export function installAndroidBack() {
  window.__galleryBack = requestBack;
}
