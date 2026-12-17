import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ImageFile } from "../platform/api";
import { Thumb, thumbPx } from "../ui/Thumb";

// Edge to edge and tightly packed on a phone, where every pixel of a small tile counts.
const DESKTOP = { pad: 12, gap: 8, target: 168, minCols: 3 };
const TOUCH = { pad: 0, gap: 2, target: 100, minCols: 4 };
const ROW_BUFFER = 2;

// Only the rows on screen are mounted. Unlike the Home grids this shows one folder in full,
// and a screenshots folder runs to thousands of photos.
export function FolderGrid(props: {
  files: ImageFile[];
  index: number;
  touch: boolean;
  // False while a dialog or the editor is on top, which have their own use for these keys.
  keys: boolean;
  dir: string;
  // Where the folder was scrolled to, kept by the caller while a photo is open.
  place: React.MutableRefObject<{ dir: string; top: number }>;
  onMenu: (index: number, x: number, y: number) => void;
  onSelect: (index: number) => void;
  onOpen: (index: number) => void;
}) {
  const { files, index, touch, keys, dir, place, onMenu, onSelect, onOpen } = props;
  const { pad, gap, target, minCols } = touch ? TOUCH : DESKTOP;
  const ref = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [top, setTop] = useState(0);

  const inner = Math.max(0, size.w - pad * 2);
  const cols = Math.max(minCols, Math.round(inner / target));
  const cell = (inner - gap * (cols - 1)) / cols;
  const stride = cell + gap;
  const rows = Math.ceil(files.length / cols);
  const first = Math.max(0, Math.floor((top - pad) / stride) - ROW_BUFFER);
  const last = Math.min(rows, Math.ceil((top + size.h) / stride) + ROW_BUFFER);

  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf.current);
    };
  }, []);

  // Returns to where it was left, or else opens centred on the current photo. Centres again when
  // a resize changes the columns, which would otherwise leave you somewhere else in the folder.
  const centredFor = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !size.w) return;
    const y = pad + Math.floor(index / cols) * stride;
    if (!centredFor.current && place.current.dir === dir) {
      centredFor.current = cols;
      el.scrollTop = place.current.top;
    }
    if (centredFor.current !== cols) {
      centredFor.current = cols;
      el.scrollTop = y - (size.h - cell) / 2;
    } else if (y < el.scrollTop) el.scrollTop = y - pad;
    else if (y + cell > el.scrollTop + size.h) el.scrollTop = y + cell + pad - size.h;
    place.current = { dir, top: el.scrollTop };
    setTop(el.scrollTop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, cols, size.w > 0]);

  useEffect(() => {
    if (!keys) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const page = Math.max(1, Math.floor(size.h / stride)) * cols;
      const to: Record<string, number> = {
        ArrowLeft: index - 1,
        ArrowRight: index + 1,
        ArrowUp: index - cols,
        ArrowDown: index + cols,
        PageUp: index - page,
        PageDown: index + page,
        Home: 0,
        End: files.length - 1,
      };
      if (e.key in to) {
        e.preventDefault();
        // A toolbar button clicked earlier keeps focus, and Enter would press it again.
        (document.activeElement as HTMLElement | null)?.blur();
        const next = to[e.key];
        // Up from the first row or down from the last stays put instead of jumping sideways.
        if (e.key.startsWith("Arrow") && (next < 0 || next >= files.length)) return;
        onSelect(Math.min(files.length - 1, Math.max(0, next)));
      } else if (e.key === "Enter" && !(document.activeElement instanceof HTMLButtonElement)) {
        onOpen(index);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keys, index, cols, stride, size.h, files.length, onSelect, onOpen]);

  const start = first * cols;
  return (
    <div
      ref={ref}
      onScroll={() => {
        if (raf.current) return;
        raf.current = requestAnimationFrame(() => {
          raf.current = 0;
          if (!ref.current) return;
          place.current = { dir, top: ref.current.scrollTop };
          setTop(ref.current.scrollTop);
        });
      }}
      className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
    >
      <div className="relative" style={{ height: rows ? pad * 2 + rows * stride - gap : 0 }}>
        {cell > 0 &&
          files.slice(start, last * cols).map((f, k) => {
            const i = start + k;
            const active = i === index && !touch;
            return (
              <button
                key={f.path}
                onClick={() => onOpen(i)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onMenu(i, e.clientX, e.clientY);
                }}
                aria-label={f.name}
                aria-current={active || undefined}
                title={touch ? undefined : f.name}
                style={{
                  left: pad + (i % cols) * stride,
                  top: pad + Math.floor(i / cols) * stride,
                  width: cell,
                  height: cell,
                }}
                className={`group absolute overflow-hidden ${touch ? "" : "rounded-lg"} ${active ? "grad p-[3px]" : ""}`}
              >
                {/* Radius as a style: Thumb strips the skeleton class by hand, and a className that
                    changed with the selection would have React put it back. */}
                <div
                  className="thumb-skeleton h-full w-full overflow-hidden"
                  style={{ borderRadius: active ? 5 : undefined }}
                >
                  <Thumb
                    path={f.path}
                    size={thumbPx(cell)}
                    alt={f.name}
                    bust={f.modified_ms}
                    settleMs={90}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                </div>
              </button>
            );
          })}
      </div>
    </div>
  );
}
