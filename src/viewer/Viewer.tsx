import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowsDownUp,
  CaretLeft,
  CaretRight,
  DotsThree,
  FilmStrip,
  FolderOpen,
  Heart,
  House,
  ImageBroken,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  PencilSimple,
  PencilSimpleLine,
  SquaresFour,
  Trash,
} from "@phosphor-icons/react";
import { isVector, type ImageFile } from "../platform/api";
import { requestBack } from "../platform/back";
import { SORT_OPTIONS, TopButton } from "../ui/controls";
import { Dropdown } from "../ui/Dropdown";
import { Filmstrip } from "./Filmstrip";
import { useImageGestures } from "./gestures";
import type { SortKey } from "../sort";
import { THEME_ICONS, type Theme } from "../ui/theme";
import { BROKEN, type useSlides } from "./useSlides";
import { MAX_ZOOM, MIN_ZOOM, type useZoom } from "./useZoom";

// Two ways to browse a folder. "grid": folder, grid, photo, with Back going up one level at a
// time. "strip": straight to a photo with the filmstrip under it, and no grid in between.
export type BrowseMode = "grid" | "strip";

// Longer than the OS double-click threshold, so the second of two fast chevron clicks
// cannot also register as a zoom gesture.
const NAV_ZOOM_GUARD_MS = 500;
// Breathing room between slides, so a swipe reads as two separate photos passing rather than
// one wide image sliding across.
const SLIDE_GAP = 24;

export function Viewer(props: {
  files: ImageFile[];
  index: number;
  current: ImageFile;
  touch: boolean;
  mode: BrowseMode;
  backToGrid: boolean;
  favourite: boolean;
  zoom: ReturnType<typeof useZoom>;
  slides: ReturnType<typeof useSlides>;
  theme: Theme;
  onCycleTheme: () => void;
  sort: SortKey;
  onSort: (sort: SortKey) => void;
  onStep: (delta: number) => void;
  onPick: (index: number) => void;
  onHome: () => void;
  onMode: (mode: BrowseMode) => void;
  onMenu: (x: number, y: number) => void;
  onOpenPicker: () => void;
  onFavourite: () => void;
  onEdit: () => void;
  onRename: () => void;
  onDelete: () => void;
  children: React.ReactNode;
}) {
  const { files, index, current, touch: isAndroid, mode, favourite, onStep } = props;
  const {
    zoom, setZoom, pan, setPan, zoomDraft, setZoomDraft, dragRef, resetView,
    applyZoomPercent, commitZoomDraft, openZoomDraft, cancelZoomDraft,
    onWheel, onMouseDown, onMouseMove, endDrag,
  } = props.zoom;
  const { slides, loadedSrcs, markLoaded } = props.slides;
  const ThemeIcon = THEME_ICONS[props.theme];
  const [stageRef, stageW] = useElementWidth();
  const zoomEscRef = useRef(false);
  const lastNavRef = useRef(0);
  // The swipe track and the photo inside it are moved by writing to these directly, not by
  // rendering their transforms -- see useImageGestures.
  const trackRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  // The chevrons sit inside the zoom container, so a nav click has to mark itself as one.
  const goByChevron = (delta: number) => {
    lastNavRef.current = performance.now();
    onStep(delta);
  };

  const gestures = useImageGestures({
    enabled: isAndroid,
    zoom,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    pan,
    width: stageW || window.innerWidth,
    canPrev: index > 0,
    canNext: index < files.length - 1,
    trackRef,
    imageRef,
    setZoom,
    setPan,
    onSwipe: onStep,
  });

  return (
    <div className="flex h-full flex-col">
      {isAndroid ? (
        <div className="flex shrink-0 items-center px-1.5 py-1">
          <TopButton title="Back" onClick={requestBack}>
            <ArrowLeft size={22} />
          </TopButton>
          <div className="min-w-0 flex-1 px-2">
            <div className="truncate text-[15px] font-semibold leading-tight">{current.name}</div>
            <div className="text-xs tabular-nums text-muted">
              {index + 1} of {files.length}
            </div>
          </div>
          {mode === "strip" && (
            <TopButton title="Grid view" onClick={() => props.onMode("grid")}>
              <SquaresFour size={22} />
            </TopButton>
          )}
          <TopButton title="More" onClick={() => props.onMenu(0, 0)}>
            <DotsThree size={26} weight="bold" />
          </TopButton>
        </div>
      ) : (
        <div className="bar flex items-center gap-1 border-b px-2 py-1.5 text-sm">
          {mode === "grid" && (
            <TopButton title={`Back to ${props.backToGrid ? "grid" : "Home"} (Backspace)`} onClick={requestBack}>
              <ArrowLeft size={17} />
            </TopButton>
          )}
          <TopButton title="Home (H)" onClick={props.onHome}>
            <House size={17} />
          </TopButton>
          <span className="ml-1 truncate font-semibold">{current.name}</span>
          <span className="ml-2 shrink-0 tabular-nums text-muted">
            {index + 1} / {files.length}
          </span>
          <div className="ml-auto flex items-center gap-1">
            <TopButton
              title={mode === "grid" ? "Filmstrip view (G)" : "Grid view (G)"}
              onClick={() => props.onMode(mode === "grid" ? "strip" : "grid")}
            >
              {mode === "grid" ? <FilmStrip size={17} /> : <SquaresFour size={17} />}
            </TopButton>
            <Dropdown
              value={props.sort}
              options={SORT_OPTIONS}
              onChange={props.onSort}
              title="Sort"
              icon={<ArrowsDownUp size={17} />}
            />
            <div className="mx-1 h-5 w-px bg-separator" />
            <TopButton title="Zoom out" onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z / 1.2))}>
              <MagnifyingGlassMinus size={17} />
            </TopButton>
            {zoomDraft === null ? (
              <button
                title="Set zoom level (%)"
                onClick={openZoomDraft}
                className="h-7 w-14 rounded-lg text-center text-xs tabular-nums text-muted transition-colors hover:bg-fill hover:text-ink"
              >
                {Math.round(zoom * 100)}%
              </button>
            ) : (
              <input
                autoFocus
                value={zoomDraft}
                inputMode="decimal"
                aria-label="Zoom level in percent"
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setZoomDraft(e.target.value)}
                onBlur={() => {
                  // Escape already cleared the draft; do not let the trailing blur commit it.
                  if (zoomEscRef.current) zoomEscRef.current = false;
                  else commitZoomDraft(zoomDraft);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitZoomDraft(zoomDraft);
                  else if (e.key === "Escape") {
                    zoomEscRef.current = true;
                    cancelZoomDraft();
                  } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                    e.preventDefault();
                    const base = parseFloat(zoomDraft);
                    const from = Number.isNaN(base) ? Math.round(zoom * 100) : base;
                    const next = Math.min(
                      MAX_ZOOM * 100,
                      Math.max(MIN_ZOOM * 100, from + (e.key === "ArrowUp" ? 1 : -1))
                    );
                    setZoomDraft(String(next));
                    applyZoomPercent(next);
                  }
                }}
                className="field h-7 w-14 px-1 text-center text-xs tabular-nums"
              />
            )}
            <TopButton title="Zoom in" onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z * 1.2))}>
              <MagnifyingGlassPlus size={17} />
            </TopButton>
            <div className="mx-1 h-5 w-px bg-separator" />
            <TopButton
              title={favourite ? "Unfavourite (F)" : "Favourite (F)"}
              onClick={props.onFavourite}
            >
              <Heart size={17} weight={favourite ? "fill" : "regular"} className={favourite ? "text-fuchsia-500" : ""} />
            </TopButton>
            <TopButton title={`Theme: ${props.theme}`} onClick={props.onCycleTheme}>
              <ThemeIcon size={17} />
            </TopButton>
            <TopButton title="Open (O)" onClick={props.onOpenPicker}>
              <FolderOpen size={17} />
            </TopButton>
            <TopButton title="Edit (E)" onClick={props.onEdit}>
              <PencilSimple size={17} />
            </TopButton>
            <TopButton title="Delete (Del)" onClick={props.onDelete}>
              <Trash size={17} />
            </TopButton>
          </div>
        </div>
      )}

      <div
        ref={stageRef}
        className="group relative flex-1 overflow-hidden"
        {...gestures.handlers}
        onWheel={onWheel}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={endDrag}
        onMouseLeave={endDrag}
        onDoubleClick={() => {
          // A chevron dblclick bubbles up here, and two fast clicks on different chevrons get
          // retargeted here by the browser -- neither should zoom the image just navigated to.
          if (performance.now() - lastNavRef.current < NAV_ZOOM_GUARD_MS) return;
          if (zoom === MIN_ZOOM) setZoom(2.5);
          else resetView();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          props.onMenu(e.clientX, e.clientY);
        }}
        style={{
          cursor: zoom > MIN_ZOOM ? (dragRef.current ? "grabbing" : "grab") : "default",
          ...gestures.handlers.style,
        }}
      >
        <div ref={trackRef} className="absolute inset-0">
          {slides.map(({ at, file, src }) => (
            <div
              key={file.path}
              className="absolute inset-0 [container-type:size]"
              // The sign goes on the operator, not the operand: `calc(-100% + -24px)` is the
              // kind of thing a parser is entitled to reject, and a rejected transform would
              // drop the neighbour straight on top of the photo being viewed.
              style={
                at
                  ? {
                      transform: `translate3d(calc(${at * 100}% ${at < 0 ? "-" : "+"} ${SLIDE_GAP}px), 0, 0)`,
                    }
                  : undefined
              }
            >
              {(!src || !loadedSrcs.has(src)) && (
                <div className="photo-skeleton thumb-skeleton absolute inset-0 m-auto aspect-[4/3] max-h-[82%] w-[min(72%,640px)] rounded-2xl" />
              )}
              {src && loadedSrcs.get(src) === BROKEN && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted">
                  <ImageBroken size={48} weight="thin" />
                  <p className="text-sm">This photo can't be shown. The file may be damaged.</p>
                </div>
              )}
              <img
                ref={at === 0 ? imageRef : undefined}
                src={src}
                onLoad={(e) => {
                  const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                  if (src) markLoaded(src, w && h ? w / h : 1);
                }}
                onError={() => src && markLoaded(src, BROKEN)}
                alt={at === 0 ? file.name : ""}
                draggable={false}
                decoding="async"
                className={`absolute inset-0 m-auto max-h-full max-w-full object-contain ${
                  isVector(file.path) ? "checker rounded-lg" : ""
                }`}
                style={{
                  visibility: src && loadedSrcs.get(src) !== BROKEN ? undefined : "hidden",
                  // A drawing has no real size: a 24px icon would be shown as a speck.
                  ...(isVector(file.path) && {
                    aspectRatio: (src && loadedSrcs.get(src)) || 1,
                    width: `min(88cqw, calc(88cqh * ${(src && loadedSrcs.get(src)) || 1}))`,
                  }),
                  ...(at === 0
                    ? {
                        transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                        // Easing a pinch is what made zooming feel like it was lagging behind
                        // the fingers: every move queued a 120ms animation to a target the
                        // next move had already replaced.
                        transition:
                          dragRef.current || gestures.active ? "none" : "transform 120ms ease-out",
                      }
                    : undefined),
                }}
              />
            </div>
          ))}
        </div>
        {/* Touch navigates by swiping, which is the same gesture these sit in the way of:
            they cover the edges of the photo where a swipe starts, and a tap that was meant
            as a swipe lands on one. The filmstrip below already shows where you are. */}
        {!isAndroid && index > 0 && (
          <NavChevron side="left" onClick={() => goByChevron(-1)}>
            <CaretLeft size={28} />
          </NavChevron>
        )}
        {!isAndroid && index < files.length - 1 && (
          <NavChevron side="right" onClick={() => goByChevron(1)}>
            <CaretRight size={28} />
          </NavChevron>
        )}
      </div>

      {mode === "strip" && (
        <Filmstrip files={files} index={index} touch={isAndroid} onPick={props.onPick} />
      )}

      {isAndroid && (
        <div className="flex shrink-0 px-2 pb-1 pt-1">
          <ActionTab
            icon={<Heart size={22} weight={favourite ? "fill" : "regular"} className={favourite ? "text-fuchsia-500" : ""} />}
            label="Favourite"
            pressed={favourite}
            onClick={props.onFavourite}
          />
          <ActionTab icon={<PencilSimple size={22} />} label="Edit" onClick={props.onEdit} />
          <ActionTab
            icon={<PencilSimpleLine size={22} />}
            label="Rename"
            onClick={props.onRename}
          />
          <ActionTab icon={<Trash size={22} />} label="Delete" onClick={props.onDelete} />
        </div>
      )}

      {props.children}
    </div>
  );
}

function ActionTab(props: {
  icon: React.ReactNode;
  label: string;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={props.onClick}
      aria-pressed={props.pressed}
      className="flex min-h-[52px] flex-1 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium text-ink transition-colors active:bg-fill"
    >
      {props.icon}
      {props.label}
    </button>
  );
}

function NavChevron(props: {
  side: "left" | "right";
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      aria-label={props.side === "left" ? "Previous photo" : "Next photo"}
      onClick={props.onClick}
      className={`nav-chevron absolute top-1/2 -translate-y-1/2 rounded-full bg-chip p-2 text-white opacity-0 shadow-pop transition-all hover:scale-110 focus-visible:opacity-100 active:scale-95 group-hover:opacity-100 ${
        props.side === "left" ? "left-3" : "right-3"
      }`}
    >
      {props.children}
    </button>
  );
}

// The swipe has to know how far one slide is, and the stage is the flex remainder between the
// toolbar and the filmstrip -- there is no constant for it. Callback ref for the same reason
// useCellPx uses one: the stage unmounts with the viewer.
function useElementWidth() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [w, setW] = useState(0);
  const ref = useCallback((node: HTMLDivElement | null) => setEl(node), []);
  useEffect(() => {
    if (!el) return;
    const measure = () => setW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, w] as const;
}
