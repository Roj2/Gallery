import { useEffect, useRef, useState } from "react";

const SWIPE_MIN_PX = 50;
// A swipe that drifts more vertically than horizontally is a scroll attempt, not navigation.
const SWIPE_MAX_SLOPE = 1;
// A short flick should turn the page even if it never travelled the full threshold, which is
// how every other photo app on the phone behaves.
const FLING_PX_PER_MS = 0.5;
// Past the first or last photo there is nothing to pull in, so the drag is damped instead of
// dragging a blank panel into view -- the give is what says "end of the folder".
const EDGE_RESISTANCE = 4;

export const GLIDE_MS = 260;
export const GLIDE_EASE = "cubic-bezier(0.22, 0.61, 0.36, 1)";

type Pan = { x: number; y: number };

type GestureHandlers = {
  style?: { touchAction: "none" };
  onTouchStart?: (e: React.TouchEvent) => void;
  onTouchMove?: (e: React.TouchEvent) => void;
  onTouchEnd?: (e: React.TouchEvent) => void;
  onTouchCancel?: () => void;
};

type Gestures = { dx: number; gliding: boolean; active: boolean; handlers: GestureHandlers };

/**
 * Touch handling for the viewer: pinch to zoom, drag to pan while zoomed, and a horizontal
 * swipe to change image while fitted. The swipe tracks the finger and hands back `dx` so the
 * caller can move the whole filmstrip of slides with it; `onSwipe` fires once the glide that
 * follows the release has landed, which is what makes the commit invisible. Mouse input keeps
 * its own handlers -- pointer events would unify them, but the existing wheel/drag/double-click
 * path is tuned and works.
 */
export function useImageGestures(opts: {
  enabled: boolean;
  zoom: number;
  minZoom: number;
  maxZoom: number;
  pan: Pan;
  width: number;
  canPrev: boolean;
  canNext: boolean;
  setZoom: (z: number) => void;
  setPan: (p: Pan) => void;
  onSwipe: (delta: number) => void;
}): Gestures {
  const start = useRef<{
    x: number;
    y: number;
    t: number;
    dist: number;
    zoom: number;
    pan: Pan;
    touches: number;
  } | null>(null);
  const [dx, setDx] = useState(0);
  const [gliding, setGliding] = useState(false);
  const [active, setActive] = useState(false);
  const timer = useRef(0);
  // Mirrored in a ref because the release runs in the same task as the last move, before
  // React has re-rendered with it -- reading the state there would see the offset one move
  // behind, and at the end of a fast swipe that is the difference between snapping back and
  // being left mid-drag.
  const offset = useRef(0);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!opts.enabled) return { dx: 0, gliding: false, active: false, handlers: {} };

  const spread = (t: React.TouchList) =>
    Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  const move = (to: number) => {
    offset.current = to;
    setDx(to);
  };

  // One glide for both outcomes: `commit` is the navigation to run once the track has landed
  // on the neighbouring slide, and is left out when the swipe is snapping back to where it
  // started.
  const glideTo = (to: number, commit?: () => void) => {
    setGliding(true);
    move(to);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      // Batched into one render, so the index moves in the same commit that drops the offset
      // back to zero -- the slide that was next lands exactly where the track already sits.
      commit?.();
      setGliding(false);
      move(0);
    }, GLIDE_MS);
  };

  // A tap is a swipe of zero distance; gliding it back to where it already is would put a
  // 260ms transition on the stage for every tap on the photo.
  const settle = () => {
    if (offset.current) glideTo(0);
  };

  return {
    dx,
    gliding,
    active,
    handlers: {
      // touch-action:none stops the WebView from claiming the gesture as a scroll or page zoom
      // before React sees it, which also removes any need for a non-passive preventDefault.
      style: { touchAction: "none" as const },

      onTouchStart: (e: React.TouchEvent) => {
        const t = e.touches;
        // A second swipe landing mid-glide takes over from where the track already is.
        window.clearTimeout(timer.current);
        setGliding(false);
        setActive(true);
        start.current = {
          x: t[0].clientX,
          y: t[0].clientY,
          t: performance.now(),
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
        if (t.length !== 1) return;
        if (opts.zoom > opts.minZoom) {
          opts.setPan({
            x: s.pan.x + (t[0].clientX - s.x),
            y: s.pan.y + (t[0].clientY - s.y),
          });
          return;
        }
        if (s.touches !== 1) return;
        const raw = t[0].clientX - s.x;
        const blocked = raw > 0 ? !opts.canPrev : !opts.canNext;
        move(blocked ? raw / EDGE_RESISTANCE : raw);
      },

      onTouchEnd: (e: React.TouchEvent) => {
        const s = start.current;
        start.current = null;
        setActive(false);
        // Only a clean one-finger gesture on an unzoomed image navigates; releasing one finger
        // of a pinch must not also count as a swipe.
        if (!s || s.touches !== 1 || s.zoom > opts.minZoom || e.touches.length > 0) return settle();
        const end = e.changedTouches[0];
        if (!end) return settle();
        const moved = end.clientX - s.x;
        const dy = end.clientY - s.y;
        const speed = Math.abs(moved) / Math.max(1, performance.now() - s.t);
        const far = Math.abs(moved) >= Math.min(SWIPE_MIN_PX, opts.width * 0.25);
        const straight = Math.abs(dy) <= Math.abs(moved) * SWIPE_MAX_SLOPE;
        const delta = moved < 0 ? 1 : -1;
        const reachable = delta > 0 ? opts.canNext : opts.canPrev;

        if (straight && reachable && (far || speed >= FLING_PX_PER_MS))
          glideTo(-delta * opts.width, () => opts.onSwipe(delta));
        else settle();
      },

      // Android takes the gesture away mid-swipe often enough to matter -- the back gesture
      // from the edge, the notification shade, a call arriving -- and it does that by
      // cancelling the touch rather than ending it. Without this the photo is simply left
      // wherever the finger abandoned it, half off the screen with no way back.
      onTouchCancel: () => {
        start.current = null;
        setActive(false);
        settle();
      },
    },
  };
}
