import { useRef } from "react";

const SWIPE_MIN_PX = 50;
// A swipe that drifts more vertically than horizontally is a scroll attempt, not navigation.
const SWIPE_MAX_SLOPE = 1;

type Pan = { x: number; y: number };

/**
 * Touch handling for the viewer: pinch to zoom, drag to pan while zoomed, and a horizontal
 * swipe to change image while fitted. Mouse input keeps its own handlers -- pointer events
 * would unify them, but the existing wheel/drag/double-click path is tuned and works.
 */
export function useImageGestures(opts: {
  enabled: boolean;
  zoom: number;
  minZoom: number;
  maxZoom: number;
  pan: Pan;
  setZoom: (z: number) => void;
  setPan: (p: Pan) => void;
  onSwipe: (delta: number) => void;
}) {
  const start = useRef<{
    x: number;
    y: number;
    dist: number;
    zoom: number;
    pan: Pan;
    touches: number;
  } | null>(null);

  if (!opts.enabled) return {};

  const spread = (t: React.TouchList) =>
    Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  return {
    // touch-action:none stops the WebView from claiming the gesture as a scroll or page zoom
    // before React sees it, which also removes any need for a non-passive preventDefault.
    style: { touchAction: "none" as const },

    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches;
      start.current = {
        x: t[0].clientX,
        y: t[0].clientY,
        dist: t.length >= 2 ? spread(t) : 0,
        zoom: opts.zoom,
        pan: opts.pan,
        touches: t.length,
      };
    },

    onTouchMove: (e: React.TouchEvent) => {
      const s = start.current;
      if (!s) return;
      const t = e.touches;

      if (t.length >= 2 && s.dist > 0) {
        const next = Math.min(opts.maxZoom, Math.max(opts.minZoom, (s.zoom * spread(t)) / s.dist));
        opts.setZoom(next);
        if (next === opts.minZoom) opts.setPan({ x: 0, y: 0 });
        return;
      }
      if (t.length === 1 && opts.zoom > opts.minZoom) {
        opts.setPan({
          x: s.pan.x + (t[0].clientX - s.x),
          y: s.pan.y + (t[0].clientY - s.y),
        });
      }
    },

    onTouchEnd: (e: React.TouchEvent) => {
      const s = start.current;
      start.current = null;
      // Only a clean one-finger gesture on an unzoomed image navigates; releasing one finger
      // of a pinch must not also count as a swipe.
      if (!s || s.touches !== 1 || s.zoom > opts.minZoom || e.touches.length > 0) return;
      const end = e.changedTouches[0];
      if (!end) return;
      const dx = end.clientX - s.x;
      const dy = end.clientY - s.y;
      if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dy) > Math.abs(dx) * SWIPE_MAX_SLOPE) return;
      opts.onSwipe(dx < 0 ? 1 : -1);
    },
  };
}
