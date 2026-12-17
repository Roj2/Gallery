import { useEffect, useRef, useState } from "react";
import type { ImageFile } from "../platform/api";
import { Thumb, thumbPx } from "../ui/Thumb";

const THUMB = 64;
const STRIDE = 70;
const STRIP_PAD = 8;
const STRIP_BUFFER = 6;
const THUMB_PX = thumbPx(THUMB);

export function Filmstrip(props: {
  files: ImageFile[];
  index: number;
  touch: boolean;
  onPick: (index: number) => void;
}) {
  const { files, index } = props;
  const stripRef = useRef<HTMLDivElement>(null);
  // Guessed from the window until the strip reports its own, so it opens on the right thumbnails.
  const [stripScroll, setStripScroll] = useState(() =>
    Math.max(0, STRIP_PAD + index * STRIDE - window.innerWidth / 2)
  );
  const [stripW, setStripW] = useState(0);
  const scrollRaf = useRef(0);
  const [thumbTip, setThumbTip] = useState<{ name: string; x: number; y: number } | null>(null);

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const measure = () => setStripW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = stripRef.current;
    if (!el || !files.length) return;
    const left = Math.max(0, STRIP_PAD + index * STRIDE + THUMB / 2 - el.clientWidth / 2);
    // Smooth-scrolling across hundreds of thumbnails animates for seconds and lands long after
    // the photo has changed; only the short hops of stepping through a folder are worth easing.
    const behavior = Math.abs(left - el.scrollLeft) > el.clientWidth ? "auto" : "smooth";
    el.scrollTo({ left, behavior });
  }, [index, files.length]);

  const onStripScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const left = e.currentTarget.scrollLeft;
    if (scrollRaf.current) return;
    scrollRaf.current = requestAnimationFrame(() => {
      scrollRaf.current = 0;
      setStripScroll(left);
    });
  };

  const stripTotal = files.length ? STRIP_PAD * 2 + files.length * STRIDE - (STRIDE - THUMB) : 0;
  const stripFirst = Math.max(0, Math.floor((stripScroll - STRIP_PAD) / STRIDE) - STRIP_BUFFER);
  const stripLast = Math.min(
    files.length,
    stripFirst + Math.ceil((stripW || 900) / STRIDE) + STRIP_BUFFER * 2
  );
  const stripWindow = files.slice(stripFirst, stripLast);

  return (
    <>
      <div
        ref={stripRef}
        onScroll={onStripScroll}
        className={`shrink-0 overflow-x-auto overflow-y-hidden py-2 ${props.touch ? "" : "bar border-t"}`}
      >
        <div style={{ position: "relative", width: stripTotal, height: THUMB }}>
          {stripWindow.map((f, k) => {
            const i = stripFirst + k;
            return (
              <button
                key={f.path}
                onClick={() => props.onPick(i)}
                style={{
                  position: "absolute",
                  left: STRIP_PAD + i * STRIDE,
                  top: 0,
                  width: THUMB,
                  height: THUMB,
                }}
                className={`overflow-hidden rounded-md p-[2px] transition-opacity ${
                  i === index ? "grad" : "opacity-60 hover:opacity-100"
                }`}
                onMouseEnter={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setThumbTip({ name: f.name, x: r.left + r.width / 2, y: r.top - 8 });
                }}
                onMouseLeave={() => setThumbTip(null)}
              >
                <div className="thumb-skeleton h-full w-full overflow-hidden rounded">
                  <Thumb
                    path={f.path}
                    size={THUMB_PX}
                    alt={f.name}
                    bust={f.modified_ms}
                    className="h-full w-full rounded object-cover"
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
      {thumbTip && (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-chip px-2.5 py-1 text-[11px] font-medium text-white shadow-pop"
          style={{ left: Math.min(Math.max(thumbTip.x, 70), window.innerWidth - 70), top: thumbTip.y }}
        >
          {thumbTip.name}
        </div>
      )}
    </>
  );
}
