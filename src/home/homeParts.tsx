import { useCallback, useEffect, useState } from "react";
import {
  ArrowCounterClockwise,
  Image as ImageIcon,
  Trash,
  X,
  type Icon,
} from "@phosphor-icons/react";
import { basename, fileUrl, formatSize, isVector, listImages, thumbnail, type TrashEntry } from "../platform/api";
import { sortFiles, type SortKey } from "../sort";
import { Thumb, thumbPx } from "../ui/Thumb";

// Starting points for the grids until they have measured themselves: a phone at 3 columns
// and a folder card at 2.
const GRID_PX = thumbPx(125);
export const COVER_PX = thumbPx(185);

type DirInfo = { cover?: string; count: number; bytes: number };
// Last known contents of each folder card, shown while it is listed again, so coming back to
// Home does not blink every card to its skeleton.
const dirCards = new Map<string, { info: DirInfo; thumb?: string }>();

export function DirCard(props: {
  dir: string;
  sort: SortKey;
  coverPx: number;
  onEmpty: (dir: string, empty: boolean) => void;
  onOpen: () => void;
  onRemove: () => void;
  onHold?: () => void;
}) {
  const cacheKey = `${props.dir}|${props.sort}`;
  const [known] = useState(() => dirCards.get(cacheKey));
  const [info, setInfo] = useState<DirInfo | null>(known?.info ?? null);
  const [thumb, setThumb] = useState(known?.thumb);
  const [ready, setReady] = useState(!!known?.thumb);

  useEffect(() => {
    if (info && ready) dirCards.set(cacheKey, { info, thumb });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, thumb, ready]);

  useEffect(() => {
    let live = true;
    listImages(props.dir)
      .then((imgs) => {
        if (!live) return;
        const s = sortFiles(imgs, props.sort);
        setInfo({
          cover: s[0]?.path,
          count: s.length,
          bytes: imgs.reduce((a, f) => a + f.size, 0),
        });
        if (!s[0]) setReady(true);
      })
      .catch(() => {
        if (live) {
          setInfo({ count: 0, bytes: 0 });
          setReady(true);
        }
      });
    return () => {
      live = false;
    };
  }, [props.dir, props.sort]);

  // Separate from the listing: the cover is re-fetched when the cards are resized past a
  // size bucket, and re-reading every folder on disk to do it would be the expensive half.
  const cover = info?.cover;
  useEffect(() => {
    if (!cover) return;
    let live = true;
    thumbnail(cover, props.coverPx)
      .catch(() => cover)
      .then((p) => live && setThumb(fileUrl(p)));
    return () => {
      live = false;
    };
  }, [cover, props.coverPx]);

  const { dir, onEmpty } = props;
  const empty = info?.count === 0;
  useEffect(() => {
    if (info) onEmpty(dir, empty);
  }, [dir, info, empty, onEmpty]);

  // Emptied, deleted or on a drive that is not plugged in. Hidden rather than forgotten, so it is
  // back as soon as it has photos again.
  if (empty) return null;

  return (
    <div className="group relative min-w-0">
      <button
        onClick={props.onOpen}
        onContextMenu={(e) => {
          if (!props.onHold) return;
          e.preventDefault();
          props.onHold();
        }}
        className="flex w-full flex-col gap-2 text-left"
      >
        <div
          className={`relative aspect-square w-full overflow-hidden rounded-2xl bg-fill ${
            ready ? "" : "thumb-skeleton"
          }`}
        >
          {thumb ? (
            <img
              src={thumb}
              alt=""
              decoding={known?.thumb ? "sync" : "async"}
              draggable={false}
              onLoad={() => setReady(true)}
              className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04] ${
                cover && isVector(cover) ? "checker !object-contain p-[14%]" : ""
              }`}
            />
          ) : (
            ready && (
              <div className="flex h-full w-full items-center justify-center text-muted">
                <ImageIcon size={32} weight="thin" />
              </div>
            )
          )}
        </div>
        <div className="min-w-0 px-0.5">
          <div className="truncate font-semibold" title={props.dir}>
            {basename(props.dir)}
          </div>
          <div className="text-[13px] tabular-nums text-muted">
            {info
              ? `${info.count} item${info.count === 1 ? "" : "s"}${
                  info.bytes ? ` · ${formatSize(info.bytes)}` : ""
                }`
              : "…"}
          </div>
        </div>
      </button>
      {!props.onHold && (
        <button
          onClick={props.onRemove}
          aria-label={`Remove ${basename(props.dir)} from Home`}
          title="Remove from Home"
          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-chip text-white opacity-0 shadow-pop transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}

// The grids hold their column count past the last breakpoint, so a cell is ~125px on a phone
// and over 300px in a maximised window on a wide monitor -- no single constant is sharp at
// both ends. The computed grid tracks are already the laid-out cell width, and thumbPx()
// buckets the result, so dragging a window edge settles on a couple of cache entries rather
// than one per pixel crossed.
export function useCellPx(initial: number) {
  // A callback ref rather than useRef: the grids this measures mount and unmount with their
  // tab, so an effect that read a ref once on mount would find nothing and never observe.
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [px, setPx] = useState(initial);
  const ref = useCallback((node: HTMLDivElement | null) => setEl(node), []);
  useEffect(() => {
    if (!el) return;
    const measure = () => {
      const track = parseFloat(getComputedStyle(el).gridTemplateColumns);
      if (track > 0) setPx(thumbPx(track));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, px] as const;
}

// The phone's grids run edge to edge, like the folder grid.
const gridClass = (touch: boolean) =>
  touch
    ? "-mx-4 grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-0.5 pb-8"
    : "grid grid-cols-3 gap-1.5 pb-8 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8";

export function SkeletonGrid(props: { touch: boolean }) {
  return (
    <div aria-busy="true" className={gridClass(props.touch)}>
      {Array.from({ length: 24 }, (_, i) => (
        <div key={i} className={`thumb-skeleton aspect-square ${props.touch ? "" : "rounded-lg"}`} />
      ))}
    </div>
  );
}

export function PhotoGrid(props: {
  items: { path: string; name: string; modified_ms?: number }[];
  touch: boolean;
  onOpen: (path: string) => void;
}) {
  const [ref, cellPx] = useCellPx(GRID_PX);
  return (
    <div
      ref={ref}
      className={gridClass(props.touch)}
    >
      {props.items.map((f) => (
        <button
          key={f.path}
          onClick={() => props.onOpen(f.path)}
          aria-label={f.name}
          title={props.touch ? undefined : f.name}
          className={`grid-item thumb-skeleton group relative aspect-square overflow-hidden ${props.touch ? "" : "rounded-lg"}`}
        >
          <Thumb
            path={f.path}
            size={cellPx}
            alt={f.name}
            bust={f.modified_ms}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
          />
        </button>
      ))}
    </div>
  );
}

export function TrashGrid(props: {
  items: TrashEntry[];
  touch: boolean;
  onPick: (entry: TrashEntry) => void;
  onRestore: (id: string) => void;
  onDelete: (entry: TrashEntry) => void;
}) {
  const [ref, cellPx] = useCellPx(GRID_PX);
  return (
    <div ref={ref} className={gridClass(props.touch)}>
      {props.items.map((e) => {
        const thumb = (
          <Thumb path={e.trashed_path} size={cellPx} alt={e.name} className="h-full w-full object-cover" />
        );
        // No hover on a phone: buttons revealed by it were invisible there but still took taps.
        if (props.touch)
          return (
            <button
              key={e.id}
              aria-label={e.name}
              onClick={() => props.onPick(e)}
              className="grid-item thumb-skeleton relative aspect-square overflow-hidden"
            >
              {thumb}
            </button>
          );
        return (
          <div
            key={e.id}
            title={e.name}
            className="grid-item thumb-skeleton group relative aspect-square overflow-hidden rounded-lg"
          >
            {thumb}
            <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/50 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
              <button
                aria-label={`Restore ${e.name}`}
                title="Restore"
                onClick={() => props.onRestore(e.id)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-neutral-900 shadow-pop transition-transform active:scale-90"
              >
                <ArrowCounterClockwise size={15} />
              </button>
              <button
                aria-label={`Delete ${e.name} permanently`}
                title="Delete permanently"
                onClick={() => props.onDelete(e)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-danger text-white shadow-pop transition-transform active:scale-90"
              >
                <Trash size={15} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function EmptyNote(props: { icon: Icon; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-16 text-center text-sm text-muted">
      <props.icon size={48} weight="thin" />
      <p>{props.children}</p>
    </div>
  );
}

export type OpenAction = { Icon: Icon; label: string; title: string; onClick: () => void };

export function EmptyHint(props: { action: OpenAction; label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-16">
      <ImageIcon size={56} weight="thin" className="text-muted" />
      <p className="text-muted">{props.label}</p>
      <button onClick={props.action.onClick} className="btn btn-accent">
        <props.action.Icon size={18} /> {props.action.label}
      </button>
    </div>
  );
}

export function Pill(props: {
  active?: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={props.onClick}
      aria-pressed={props.active}
      className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-medium transition-colors ${
        props.active
          ? "border-fuchsia-300 bg-fuchsia-50 text-fuchsia-700 dark:border-fuchsia-500/40 dark:bg-fuchsia-500/10 dark:text-fuchsia-300"
          : "border-separator bg-surface text-ink hover:bg-surface-2"
      }`}
    >
      {props.icon}
      {props.label}
    </button>
  );
}

export function NavTab(props: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={props.onClick}
      aria-current={props.active ? "page" : undefined}
      className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition-colors ${
        props.active ? "text-fuchsia-600 dark:text-fuchsia-400" : "text-muted hover:text-ink"
      }`}
    >
      {props.icon}
      {props.label}
    </button>
  );
}
