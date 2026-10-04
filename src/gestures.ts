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

type Gestures = { active: boolean; handlers: GestureHandlers };

/**
 * Touch handling for the viewer: pinch to zoom, drag to pan while zoomed, and a horizontal
 * swipe to change image while fitted.
 *
 * The moving parts are written straight to the DOM through `trackRef` and `imageRef` rather
 * than rendered from state. A touchmove arrives every frame, and re-rendering the viewer
 * (three slides plus the filmstrip window) that often costs far more than the frame budget on
 * an Android webview, so the photo fell behind the finger -- the stutter this replaces. React
 * is only told about the gesture at its boundaries: once when it starts, once when it ends.
 *
 * Mouse input keeps its own handlers -- pointer events would unify them, but the existing
 * wheel/drag/double-click path is tuned and works.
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
  trackRef: React.RefObject<HTMLElement | null>;
  imageRef: React.RefObject<HTMLElement | null>;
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
  const [active, setActive] = useState(false);
  const timer = useRef(0);
  const offset = useRef(0);
  // The navigation a finished glide still owes, so a swipe that lands while the previous one
  // is mid-flight can settle it instead of abandoning it.
  const pending = useRef<(() => void) | null>(null);
  // Zoom and pan reached during the current pinch. Pushed into React state once on release;
  // committing per move is what put a render between the fingers and the photo.
  const live = useRef<{ zoom: number; pan: Pan } | null>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!opts.enabled) return { active: false, handlers: {} };

  const spread = (t: React.TouchList) =>
    Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  const move = (to: number, glide = false) => {
    offset.current = to;
    const el = opts.trackRef.current;
    if (!el) return;
    el.style.transition = glide ? `transform ${GLIDE_MS}ms ${GLIDE_EASE}` : "none";
    el.style.transform = `translate3d(${to}px, 0, 0)`;
  };

  // Drops the track back to rest and runs whatever navigation it was gliding towards. The
  // order matters: the offset is already zero by the time React re-renders with the new
  // index, so the slide that was next lands exactly where the track sits and nothing jumps.
  const land = () => {
    window.clearTimeout(timer.current);
    const commit = pending.current;
    pending.current = null;
    move(0);
    const el = opts.trackRef.current;
    if (el) el.style.willChange = "";
    commit?.();
  };

  const glideTo = (to: number, commit?: () => void) => {
    window.clearTimeout(timer.current);
    pending.current = commit ?? null;
    move(to, true);
    timer.current = window.setTimeout(land, GLIDE_MS);
  };

  // A tap is a swipe of zero distance; gliding it back to where it already is would put a
  // 260ms transition on the stage for every tap on the photo.
  const settle = () => {
    if (offset.current) glideTo(0);
    else {
      const el = opts.trackRef.current;
      if (el) el.style.willChange = "";
    }
  };

  return {
    active,
    handlers: {
      // touch-action:none stops the WebView from claiming the gesture as a scroll or page zoom
      // before React sees it, which also removes any need for a non-passive preventDefault.
      style: { touchAction: "none" as const },

      onTouchStart: (e: React.TouchEvent) => {
        const t = e.touches;
        // Unconditional, because any glide still in flight has to be finished before a new
        // drag starts: one carrying a navigation used to be dropped on the floor, leaving the
        // track parked off-centre so a quick second swipe snapped backwards, and one springing
        // back has already zeroed the offset but still has a timer that would fire mid-drag
        // and yank the photo to centre for a frame. Landing it first is what makes browsing
        // fast feel continuous.
        land();
        setActive(true);
        live.current = null;
        const el = opts.trackRef.current;
        if (el) el.style.willChange = "transform";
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

        const paint = (zoom: number, pan: Pan) => {
          live.current = { zoom, pan };
          const el = opts.imageRef.current;
          if (el) el.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
        };

        if (t.length >= 2 && s.dist > 0) {
          const next = Math.min(opts.maxZoom, Math.max(opts.minZoom, (s.zoom * spread(t)) / s.dist));
          paint(next, next === opts.minZoom ? { x: 0, y: 0 } : live.current?.pan ?? s.pan);
          return;
        }
        if (t.length !== 1) return;
        // The gesture's own zoom, not React's: state is not updated until release, so reading
        // opts.zoom here would still see the level the photo was at before the pinch started.
        if ((live.current?.zoom ?? opts.zoom) > opts.minZoom) {
          paint(live.current?.zoom ?? opts.zoom, {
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
        const reached = live.current;
        live.current = null;
        if (reached) {
          opts.setZoom(reached.zoom);
          opts.setPan(reached.pan);
        }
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
        const reached = live.current;
        live.current = null;
        if (reached) {
          opts.setZoom(reached.zoom);
          opts.setPan(reached.pan);
        }
        settle();
      },
    },
  };
}
