import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ImageFile } from "./api";
import { Thumb, thumbPx } from "./Thumb";

const PAD = 12;
const GAP = 8;
const CELL_TARGET = 168;
const ROW_BUFFER = 2;

// Only the rows on screen are mounted. Unlike the Home grids this shows one folder in full,
// and a screenshots folder runs to thousands of photos.
export function FolderGrid(props: {
  files: ImageFile[];
  index: number;
  onSelect: (index: number) => void;
  onOpen: (index: number) => void;
}) {
  const { files, index, onSelect, onOpen } = props;
  const ref = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [top, setTop] = useState(0);

  const inner = Math.max(0, size.w - PAD * 2);
  const cols = Math.max(3, Math.round(inner / CELL_TARGET));
  const cell = (inner - GAP * (cols - 1)) / cols;
  const stride = cell + GAP;
  const rows = Math.ceil(files.length / cols);
  const first = Math.max(0, Math.floor((top - PAD) / stride) - ROW_BUFFER);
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

  // Opens centred on the photo you came from, and again when a resize changes the columns,
  // which would otherwise leave you somewhere else in the folder.
  const centredFor = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !size.w) return;
    const y = PAD + Math.floor(index / cols) * stride;
    if (centredFor.current !== cols) {
      centredFor.current = cols;
      el.scrollTop = y - (size.h - cell) / 2;
    } else if (y < el.scrollTop) el.scrollTop = y - PAD;
    else if (y + cell > el.scrollTop + size.h) el.scrollTop = y + cell + PAD - size.h;
    setTop(el.scrollTop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, cols, size.w > 0]);

  useEffect(() => {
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
  }, [index, cols, stride, size.h, files.length, onSelect, onOpen]);

  const start = first * cols;
  return (
    <div
      ref={ref}
      onScroll={() => {
        if (raf.current) return;
        raf.current = requestAnimationFrame(() => {
          raf.current = 0;
          if (ref.current) setTop(ref.current.scrollTop);
        });
      }}
      className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
    >
      <div className="relative" style={{ height: rows ? PAD * 2 + rows * stride - GAP : 0 }}>
        {cell > 0 &&
          files.slice(start, last * cols).map((f, k) => {
            const i = start + k;
            const active = i === index;
            return (
              <button
                key={f.path}
                onClick={() => onOpen(i)}
                aria-label={f.name}
                aria-current={active || undefined}
                title={f.name}
                style={{
                  left: PAD + (i % cols) * stride,
                  top: PAD + Math.floor(i / cols) * stride,
                  width: cell,
                  height: cell,
                }}
                className={`group absolute overflow-hidden rounded-lg ${active ? "grad p-[3px]" : ""}`}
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
