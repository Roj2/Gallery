import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ImageBroken } from "@phosphor-icons/react";
import { fileUrl, isVector, thumbnail } from "../platform/api";

// What a thumbnail has to cover is its cell in *device* pixels, not CSS pixels: a phone at
// DPR 3 needs three times what a 100% Windows display does, and asking for the CSS size is
// what made every thumbnail look soft on Android. Rounding to 32px steps keeps this to one
// cache entry per call site instead of one per unusual DPR, and the cap bounds the cost on
// a 4x display. Read once -- a window dragged to another monitor only means the next
// thumbnail is requested at a stale size, which is invisible.
export const thumbPx = (cssBox: number) =>
  Math.min(1024, Math.ceil((cssBox * Math.min(window.devicePixelRatio || 1, 3)) / 32) * 32);

// Thumbnails already resolved this session. Going back to a grid mounts every cell again, and
// without this each one blinked to its skeleton while asking Rust for a file it already had.
const resolved = new Map<string, string>();
// The same by photo alone, at whatever size came last: a grid mounts with a guessed cell size
// and corrects it once measured, and a slightly soft thumbnail beats a blank one meanwhile.
const anySize = new Map<string, string>();

export function Thumb(props: {
  path: string;
  size: number;
  alt: string;
  className: string;
  bust?: number;
  // Wait this long after mounting before asking for the thumbnail. Flinging through a big
  // folder mounts thousands of cells, and Rust generates only a few thumbnails at once: without
  // the pause, the cells you stop on queue behind every one you flew past. For grids that only
  // mount what is on or near the screen, so it also skips the visibility check below.
  settleMs?: number;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const photoKey = `${props.path}|${props.bust}`;
  const key = `${photoKey}|${props.size}`;
  const [src, setSrc] = useState(() => resolved.get(key) ?? anySize.get(photoKey) ?? "");
  const [instant] = useState(src !== "");
  const [broken, setBroken] = useState(false);
  const [near, setNear] = useState(!!props.settleMs);

  // The Photos tab renders every image in every recent folder at once, so asking for a
  // thumbnail on mount would queue thousands of decodes for cells nobody has scrolled to.
  // This is what loading="lazy" used to do for us before the src became a generated file.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "300px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (instant) ref.current?.parentElement?.classList.remove("thumb-skeleton");
  }, [instant]);

  useEffect(() => {
    if (!near) return;
    const known = resolved.get(key);
    if (known) {
      setSrc(known);
      // Without a modified time there is no telling whether the file changed since.
      if (props.bust !== undefined) return;
    }
    let live = true;
    // Deliberately not cleared first: size changes when the window is resized across a
    // bucket, and blanking every cell to its skeleton while the new copies are fetched
    // makes a drag-resize flash the whole grid. The old thumbnail stays until it is
    // replaced, which is also what an edited image wants.
    const load = () =>
      thumbnail(props.path, props.size)
        // SVG and AVIF have no decoder here, and an unreadable file should still try to paint.
        .catch(() => props.path)
        .then((p) => {
          const url = fileUrl(p);
          resolved.set(key, url);
          anySize.set(photoKey, url);
          if (!live) return;
          setBroken(false);
          setSrc(url);
        });
    const t = props.settleMs ? window.setTimeout(load, props.settleMs) : void load();
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [near, key, photoKey, props.path, props.size, props.bust, props.settleMs]);

  if (broken)
    return (
      <span className="flex h-full w-full items-center justify-center text-muted">
        <ImageBroken size={24} weight="light" aria-label={`${props.alt} can't be shown`} />
      </span>
    );

  return (
    <img
      ref={ref}
      src={src || undefined}
      // A src-less img paints its alt text, which would flash filenames across the grid.
      alt={src ? props.alt : ""}
      // Async decoding leaves a blank frame, which is the flash a known thumbnail must not have.
      decoding={instant ? "sync" : "async"}
      draggable={false}
      onLoad={(e) => e.currentTarget.parentElement?.classList.remove("thumb-skeleton")}
      onError={(e) => {
        e.currentTarget.parentElement?.classList.remove("thumb-skeleton");
        setBroken(true);
        resolved.delete(key);
        anySize.delete(photoKey);
      }}
      // An icon has to be seen whole, and a black one would vanish on the dark theme.
      className={`${props.className} ${isVector(props.path) ? "checker !object-contain p-[14%]" : ""}`}
      // Chromium outlines an img that has no src, which showed as a broken border around every
      // tile still loading. Hidden rather than unmounted: the observer above needs its box.
      style={src ? undefined : { visibility: "hidden" }}
    />
  );
}
