import { useCallback, useEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AppWindow,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Copy,
  ExternalLink,
  Folder,
  FolderOpen,
  Heart,
  Home,
  Image as ImageIcon,
  Info,
  Monitor,
  Moon,
  Pencil,
  PenLine,
  RefreshCw,
  RotateCcw,
  Star,
  Sun,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import {
  basename,
  deleteTrashItem,
  dirname,
  emptyTrash,
  fileUrl,
  formatSize,
  getCliFile,
  IMAGE_EXT_FILTER,
  listImages,
  listTrash,
  loadPrefs,
  openWithDialog,
  savePrefs,
  renameFile,
  thumbnail,
  restoreTrash,
  revealInExplorer,
  trashImage,
  type ImageFile,
  scanImageFolders,
  type TrashEntry,
} from "./api";
import { usePlatform } from "./platform";
import { useImageGestures } from "./gestures";
import { requestBack, useBackHandler } from "./back";
import StorageGate from "./android/StorageGate";
import { Dropdown, type DropdownOption } from "./Dropdown";
import Editor from "./Editor";

type Theme = "system" | "light" | "dark";
const THEME_ORDER: Theme[] = ["system", "light", "dark"];
const THEME_ICONS = { system: Monitor, light: Sun, dark: Moon };

type SortKey =
  | "date-desc"
  | "date-asc"
  | "name-asc"
  | "name-desc"
  | "size-desc"
  | "size-asc";
const SORT_OPTIONS: DropdownOption<SortKey>[] = [
  { value: "date-desc", label: "Newest first" },
  { value: "date-asc", label: "Oldest first" },
  { value: "name-asc", label: "Name (A→Z)" },
  { value: "name-desc", label: "Name (Z→A)" },
  { value: "size-desc", label: "Largest first" },
  { value: "size-asc", label: "Smallest first" },
];
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

const THUMB = 64;
const STRIDE = 70;
const STRIP_PAD = 8;
const STRIP_BUFFER = 6;
// Longer than the OS double-click threshold, so the second of two fast chevron clicks
// cannot also register as a zoom gesture.
const NAV_ZOOM_GUARD_MS = 500;
const MIN_ZOOM = 1;
const MAX_ZOOM = 10;
// Breathing room between slides, so a swipe reads as two separate photos passing rather than
// one wide image sliding across.
const SLIDE_GAP = 24;
// What a thumbnail has to cover is its cell in *device* pixels, not CSS pixels: a phone at
// DPR 3 needs three times what a 100% Windows display does, and asking for the CSS size is
// what made every thumbnail look soft on Android. Rounding to 32px steps keeps this to one
// cache entry per call site instead of one per unusual DPR, and the cap bounds the cost on
// a 4x display. Read once -- a window dragged to another monitor only means the next
// thumbnail is requested at a stale size, which is invisible.
const thumbPx = (cssBox: number) =>
  Math.min(1024, Math.ceil((cssBox * Math.min(window.devicePixelRatio || 1, 3)) / 32) * 32);
const THUMB_PX = thumbPx(THUMB);
// Starting points for the grids until they have measured themselves: a phone at 3 columns
// and a folder card at 2.
const GRID_PX = thumbPx(125);
const COVER_PX = thumbPx(185);

function sortFiles(imgs: ImageFile[], sort: SortKey): ImageFile[] {
  const cmp = sort.startsWith("name")
    ? (a: ImageFile, b: ImageFile) => collator.compare(a.name, b.name)
    : sort.startsWith("size")
    ? (a: ImageFile, b: ImageFile) => a.size - b.size
    : (a: ImageFile, b: ImageFile) => a.modified_ms - b.modified_ms;
  const s = [...imgs].sort(cmp);
  return sort.endsWith("desc") ? s.reverse() : s;
}

function useTheme() {
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem("theme") as Theme) || "system"
  );
  useEffect(() => {
    localStorage.setItem("theme", theme);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      document.documentElement.classList.toggle(
        "dark",
        theme === "dark" || (theme === "system" && mq.matches)
      );
    apply();
    if (theme === "system") {
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }
  }, [theme]);
  const cycle = () =>
    setTheme((t) => THEME_ORDER[(THEME_ORDER.indexOf(t) + 1) % THEME_ORDER.length]);
  return { theme, cycle };
}

type HomeTab = "folders" | "photos" | "favourites" | "trash";
const HOME_TAB_DEFAULT: HomeTab = "folders";

export default function App() {
  const { theme, cycle } = useTheme();
  const [view, setView] = useState<"home" | "viewer">("home");
  const [homeTab, setHomeTab] = useState<HomeTab>("folders");
  const [files, setFiles] = useState<ImageFile[]>([]);
  const [dir, setDir] = useState("");
  const [index, setIndex] = useState(0);
  const [recentDirs, setRecentDirs] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [photos, setPhotos] = useState<ImageFile[] | null>(null);
  const [trashItems, setTrashItems] = useState<TrashEntry[] | null>(null);
  const [sort, setSort] = useState<SortKey>(
    () => (localStorage.getItem("sort") as SortKey) || "date-desc"
  );
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [thumbTip, setThumbTip] = useState<{ name: string; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [appVersion, setAppVersion] = useState("");
  const [about, setAbout] = useState(false);
  const [version, setVersion] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [zoomDraft, setZoomDraft] = useState<string | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const zoomEscRef = useRef(false);
  const zoomAtOpenRef = useRef(1);
  const { isAndroid, storageGranted, refresh: refreshPlatform } = usePlatform();
  const [coverGridRef, coverPx] = useCellPx(COVER_PX);
  const [stageRef, stageW] = useElementWidth();
  const lastNavRef = useRef(0);
  const stripRef = useRef<HTMLDivElement>(null);
  // The swipe track and the photo inside it are moved by writing to these directly, not by
  // rendering their transforms -- see useImageGestures.
  const trackRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const sortRef = useRef(sort);
  const curPathRef = useRef("");
  const filesRef = useRef<ImageFile[]>([]);
  const indexRef = useRef(0);
  const [stripScroll, setStripScroll] = useState(0);
  const [stripW, setStripW] = useState(0);
  const scrollRaf = useRef(0);

  const current = files[index] as ImageFile | undefined;
  const isFav = current ? favorites.includes(current.path) : false;

  const resetView = () => {
    setZoom(MIN_ZOOM);
    setPan({ x: 0, y: 0 });
    setZoomDraft(null);
  };

  const applyZoomPercent = (pct: number) => {
    const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pct / 100));
    setZoom(nz);
    if (nz === MIN_ZOOM) setPan({ x: 0, y: 0 });
  };

  const commitZoomDraft = (raw: string) => {
    const v = parseFloat(raw);
    if (!Number.isNaN(v)) applyZoomPercent(v);
    setZoomDraft(null);
  };

  const openZoomDraft = () => {
    zoomAtOpenRef.current = zoom;
    setZoomDraft(String(Math.round(zoom * 100)));
  };

  const recordDir = useCallback((d: string) => {
    setRecentDirs((prev) => [d, ...prev.filter((x) => x !== d)]);
  }, []);

  const loadFile = useCallback(
    async (filePath: string) => {
      const d = dirname(filePath);
      const imgs = sortFiles(await listImages(d), sortRef.current);
      const i = imgs.findIndex((f) => f.path === filePath);
      setFiles(imgs);
      setDir(d);
      setIndex(i >= 0 ? i : 0);
      setEditing(false);
      resetView();
      recordDir(d);
      setView("viewer");
    },
    [recordDir]
  );

  const loadDir = useCallback(
    async (d: string) => {
      const imgs = sortFiles(await listImages(d).catch(() => []), sortRef.current);
      setFiles(imgs);
      setDir(d);
      setIndex(0);
      setEditing(false);
      resetView();
      recordDir(d);
      setView("viewer");
    },
    [recordDir]
  );

  // Android has no folder picker that yields a real path -- the system picker hands back
  // content:// URIs, which none of the path-based commands accept. Discovering the folders
  // that actually hold images replaces it, seeded once so a folder the user removed from
  // Home does not reappear on the next launch.
  const rescanFolders = useCallback(async () => {
    try {
      setRecentDirs((await scanImageFolders()).map((f) => f.path));
    } catch {
      // Access can be revoked between launches; keep the existing list rather than
      // blanking Home because one scan failed.
    }
  }, []);

  const removeRecent = useCallback((d: string) => {
    setRecentDirs((prev) => prev.filter((x) => x !== d));
  }, []);

  const toggleFavorite = useCallback((path: string) => {
    setFavorites((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [path, ...prev]
    );
  }, []);

  const doRestore = useCallback(async (id: string) => {
    try {
      await restoreTrash(id);
      setTrashItems((prev) => prev?.filter((t) => t.id !== id) ?? prev);
    } catch (err) {
      window.alert(String(err));
    }
  }, []);

  const doDeletePermanent = useCallback(async (entry: TrashEntry) => {
    if (!window.confirm(`Permanently delete "${entry.name}"? This cannot be undone.`)) return;
    await deleteTrashItem(entry.id);
    setTrashItems((prev) => prev?.filter((t) => t.id !== entry.id) ?? prev);
  }, []);

  const doEmptyTrash = useCallback(async () => {
    if (!window.confirm("Permanently delete all items in Trash? This cannot be undone.")) return;
    await emptyTrash();
    setTrashItems([]);
  }, []);

  useEffect(() => {
    getCliFile().then((f) => {
      if (f) loadFile(f);
    });
    const unlisten = listen<string>("open-file", (e) => loadFile(e.payload));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [loadFile]);

  useEffect(() => {
    const readLegacy = (k: string) => {
      try {
        const v = JSON.parse(localStorage.getItem(k) || "[]");
        return Array.isArray(v) ? (v as string[]) : [];
      } catch {
        return [];
      }
    };
    loadPrefs().then((raw) => {
      let p: { recentDirs?: string[]; favorites?: string[] } = {};
      if (raw) {
        try {
          p = JSON.parse(raw);
        } catch {}
      }
      setRecentDirs(Array.isArray(p.recentDirs) ? p.recentDirs : readLegacy("recentDirs"));
      setFavorites(Array.isArray(p.favorites) ? p.favorites : readLegacy("favorites"));
      setHydrated(true);
    });
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    savePrefs(JSON.stringify({ recentDirs, favorites }));
  }, [hydrated, recentDirs, favorites]);

  const seededRef = useRef(false);
  useEffect(() => {
    if (!hydrated || !isAndroid || !storageGranted || seededRef.current) return;
    if (recentDirs.length) return;
    seededRef.current = true;
    rescanFolders();
  }, [hydrated, isAndroid, storageGranted, recentDirs.length, rescanFolders]);

  useEffect(() => {
    filesRef.current = files;
    indexRef.current = index;
    curPathRef.current = files[index]?.path || "";
  }, [files, index]);

  useEffect(() => {
    getVersion().then(setAppVersion).catch(() => {});
  }, []);

  useEffect(() => {
    sortRef.current = sort;
    localStorage.setItem("sort", sort);
    setFiles((prev) => {
      if (!prev.length) return prev;
      const s = sortFiles(prev, sort);
      const ni = s.findIndex((f) => f.path === curPathRef.current);
      if (ni >= 0) setIndex(ni);
      return s;
    });
  }, [sort]);

  useEffect(() => {
    if (view !== "home" || homeTab !== "photos") return;
    let live = true;
    setPhotos(null);
    Promise.all(recentDirs.map((d) => listImages(d).catch(() => [] as ImageFile[]))).then(
      (lists) => {
        if (!live) return;
        const seen = new Set<string>();
        const uniq = lists.flat().filter((f) => (seen.has(f.path) ? false : seen.add(f.path)));
        setPhotos(uniq);
      }
    );
    return () => {
      live = false;
    };
  }, [view, homeTab, recentDirs]);

  useEffect(() => {
    if (view !== "home" || homeTab !== "trash") return;
    let live = true;
    setTrashItems(null);
    listTrash()
      .then((t) => live && setTrashItems(t))
      .catch(() => live && setTrashItems([]));
    return () => {
      live = false;
    };
  }, [view, homeTab]);

  const go = useCallback(
    (delta: number) => {
      setIndex((i) => Math.min(files.length - 1, Math.max(0, i + delta)));
      resetView();
    },
    [files.length]
  );

  // The chevrons sit inside the zoom container, so a nav click has to mark itself as one.
  const goByChevron = (delta: number) => {
    lastNavRef.current = performance.now();
    go(delta);
  };

  const openPicker = useCallback(async () => {
    const f = await open({
      multiple: false,
      filters: [{ name: "Images", extensions: IMAGE_EXT_FILTER }],
    });
    if (typeof f === "string") await loadFile(f);
  }, [loadFile]);

  const removeCurrent = useCallback(async () => {
    if (!current) return;
    if (!window.confirm(`Move "${current.name}" to Trash?`)) return;
    await trashImage(current.path);
    setFiles((fs) => {
      const next = fs.filter((_, i) => i !== index);
      setIndex((i) => Math.min(i, Math.max(0, next.length - 1)));
      return next;
    });
    resetView();
  }, [current, index]);

  const copyImage = useCallback(async () => {
    if (!current) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = fileUrl(current.path);
    });
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext("2d")!.drawImage(img, 0, 0);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"));
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  }, [current]);

  const doRename = useCallback(async () => {
    if (!current || !renaming?.trim()) return;
    try {
      const newPath = await renameFile(current.path, renaming);
      setRenaming(null);
      await loadFile(newPath);
    } catch (err) {
      window.alert(String(err));
    }
  }, [current, renaming, loadFile]);

  useEffect(() => {
    if (view !== "viewer" || editing || renaming !== null || zoomDraft !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "Home") { setIndex(0); resetView(); }
      else if (e.key === "End") { setIndex(Math.max(0, files.length - 1)); resetView(); }
      else if (e.key === "Delete") removeCurrent();
      else if (e.key.toLowerCase() === "e" && current) setEditing(true);
      else if (e.key.toLowerCase() === "o") openPicker();
      else if (e.key.toLowerCase() === "h") setView("home");
      else if (e.key.toLowerCase() === "f" && current) toggleFavorite(current.path);
      else if (e.key === "F2" && current) setRenaming(current.name);
      else if (e.ctrlKey && e.key.toLowerCase() === "c" && current) copyImage();
      else if (e.key === "Escape") resetView();
      else if (e.key === "Backspace") requestBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, editing, renaming, zoomDraft, go, removeCurrent, openPicker, current, files.length, copyImage, toggleFavorite]);

  useEffect(() => {
    if (view !== "viewer") return;
    const el = stripRef.current;
    if (!el) return;
    const measure = () => setStripW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);

  useEffect(() => {
    const el = stripRef.current;
    if (!el || !files.length) return;
    const left = Math.max(0, STRIP_PAD + index * STRIDE + THUMB / 2 - el.clientWidth / 2);
    // Smooth-scrolling across hundreds of thumbnails animates for seconds and lands long after
    // the photo has changed; only the short hops of stepping through a folder are worth easing.
    const behavior = Math.abs(left - el.scrollLeft) > el.clientWidth ? "auto" : "smooth";
    el.scrollTo({ left, behavior });
  }, [index, files.length]);

  // ponytail: 2s dir poll; swap for a notify-based file watcher if folders get huge
  useEffect(() => {
    if (view !== "viewer" || !dir || editing) return;
    const t = setInterval(async () => {
      const raw = await listImages(dir).catch(() => null);
      if (!raw) return;
      const imgs = sortFiles(raw, sortRef.current);
      const prev = filesRef.current;
      // Bail out here, not inside a setFiles updater. An updater that returns the
      // previous value still queues an update whose closure pins this listing, and
      // React only drains that queue on its next render — so an idle window grew by
      // one whole listing every tick until the renderer hit V8's heap cap.
      if (prev.length === imgs.length && prev.every((p, i) => p.path === imgs[i].path)) return;
      const ni = imgs.findIndex((f) => f.path === curPathRef.current);
      setFiles(imgs);
      setIndex(ni >= 0 ? ni : Math.min(indexRef.current, Math.max(0, imgs.length - 1)));
    }, 2000);
    return () => clearInterval(t);
  }, [view, dir, editing]);

  const onWheel = (e: React.WheelEvent) => {
    const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    setZoom((z) => {
      const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * factor));
      if (nz === MIN_ZOOM) setPan({ x: 0, y: 0 });
      return nz;
    });
  };

  const onMouseDown = (e: React.MouseEvent) => {
    if (zoom === MIN_ZOOM) return;
    dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };
  const onMouseMove = (e: React.MouseEvent) => {
    const d = dragRef.current;
    if (!d) return;
    setPan({ x: d.px + (e.clientX - d.x), y: d.py + (e.clientY - d.y) });
  };
  const endDrag = () => (dragRef.current = null);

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
    onSwipe: go,
  });

  // Android's back gesture and the toolbar button share one ladder: shed whatever is layered
  // over the photo first, then the photo itself, then the tab. Returning false is what lets
  // Android close the app, so only Home on its starting tab may do that. The editor registers
  // its own handler, which runs ahead of this one while it is open.
  useBackHandler(() => {
    if (about) {
      setAbout(false);
      return true;
    }
    if (zoomDraft !== null) {
      setZoom(zoomAtOpenRef.current);
      setZoomDraft(null);
      return true;
    }
    if (renaming !== null) {
      setRenaming(null);
      return true;
    }
    if (menu) {
      setMenu(null);
      return true;
    }
    if (view === "viewer") {
      setView("home");
      return true;
    }
    if (homeTab !== HOME_TAB_DEFAULT) {
      setHomeTab(HOME_TAB_DEFAULT);
      return true;
    }
    return false;
  });

  const openAction = isAndroid
    ? { Icon: RefreshCw, label: "Scan for photos", title: "Rescan for photos", onClick: rescanFolders }
    : { Icon: FolderOpen, label: "Open Image", title: "Open image (O)", onClick: openPicker };

  const ThemeIcon = THEME_ICONS[theme];
  // The neighbours are mounted, not just prefetched: they are what a swipe drags into view,
  // and having them already decoded is also what stops a chevron or arrow key from flashing
  // an empty frame while the next photo is read off disk.
  const slides = ([-1, 0, 1] as const)
    .map((at) => ({ at, file: files[index + at] }))
    .filter((s): s is { at: -1 | 0 | 1; file: ImageFile } => !!s.file);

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

  if (isAndroid && !storageGranted) return <StorageGate onRetry={refreshPlatform} />;

  if (view === "home") {
    const showSort = homeTab === "folders" || homeTab === "photos";
    const label =
      homeTab === "favourites"
        ? "Favourites"
        : homeTab === "photos"
        ? "Photos"
        : homeTab === "trash"
        ? "Trash"
        : "Recent";
    const favItems = favorites.map((p) => ({ path: p, name: basename(p) }));

    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between px-3 py-2">
          <span className="pl-1 text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
            {appVersion && `v${appVersion}`}
          </span>
          <div className="flex items-center gap-1">
            <TopButton title="About Gallery" onClick={() => setAbout(true)}>
              <Info size={17} />
            </TopButton>
            <TopButton title={`Theme: ${theme}`} onClick={cycle}>
              <ThemeIcon size={17} />
            </TopButton>
            <TopButton title={openAction.title} onClick={openAction.onClick}>
              <openAction.Icon size={17} />
            </TopButton>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4">
          <div className="grid grid-cols-2 gap-3 pt-1">
            <Pill
              active={homeTab === "favourites"}
              icon={<Star size={18} className={homeTab === "favourites" ? "fill-current" : ""} />}
              label="Favourites"
              onClick={() => setHomeTab("favourites")}
            />
            <Pill
              active={homeTab === "trash"}
              icon={<Trash2 size={18} />}
              label="Trash"
              onClick={() => setHomeTab("trash")}
            />
          </div>

          <div className="flex items-center justify-between py-3">
            <span className="text-lg font-semibold">{label}</span>
            {showSort && (
              <Dropdown value={sort} options={SORT_OPTIONS} onChange={setSort} title="Sort order" />
            )}
            {homeTab === "trash" && trashItems && trashItems.length > 0 && (
              <button
                onClick={doEmptyTrash}
                className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 dark:border-red-500/40 dark:text-red-400 dark:hover:bg-red-500/10"
              >
                Empty trash
              </button>
            )}
          </div>

          {homeTab === "folders" &&
            (recentDirs.length ? (
              <div
                ref={coverGridRef}
                className="grid grid-cols-2 gap-x-3 gap-y-5 pb-8 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
              >
                {recentDirs.map((d) => (
                  <DirCard
                    key={d}
                    dir={d}
                    sort={sort}
                    coverPx={coverPx}
                    onOpen={() => loadDir(d)}
                    onRemove={() => removeRecent(d)}
                  />
                ))}
              </div>
            ) : (
              <EmptyHint action={openAction} label="No folders yet" />
            ))}

          {homeTab === "photos" &&
            (photos === null ? (
              <p className="py-16 text-center text-sm text-neutral-400">Loading…</p>
            ) : photos.length ? (
              <PhotoGrid items={sortFiles(photos, sort)} onOpen={loadFile} />
            ) : (
              <EmptyHint action={openAction} label="No photos yet" />
            ))}

          {homeTab === "favourites" &&
            (favItems.length ? (
              <PhotoGrid items={favItems} onOpen={loadFile} />
            ) : (
              <p className="py-16 text-center text-sm text-neutral-400">
                No favourites yet — press the heart on an image.
              </p>
            ))}

          {homeTab === "trash" &&
            (trashItems === null ? (
              <p className="py-16 text-center text-sm text-neutral-400">Loading…</p>
            ) : trashItems.length ? (
              <TrashGrid items={trashItems} onRestore={doRestore} onDelete={doDeletePermanent} />
            ) : (
              <p className="py-16 text-center text-sm text-neutral-400">Trash is empty.</p>
            ))}
        </div>

        <div className="flex border-t border-neutral-200 bg-white/80 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-900/80">
          <NavTab
            active={homeTab === "photos"}
            icon={<ImageIcon size={20} />}
            label="Photos"
            onClick={() => setHomeTab("photos")}
          />
          <NavTab
            active={homeTab === "folders"}
            icon={<Folder size={20} />}
            label="Folders"
            onClick={() => setHomeTab("folders")}
          />
        </div>

        {about && <About version={appVersion} onClose={() => setAbout(false)} />}
      </div>
    );
  }

  if (!current) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <ImageIcon size={64} className="text-neutral-300 dark:text-neutral-600" />
        <p className="text-neutral-500 dark:text-neutral-400">
          {dir ? "No images in this folder" : "No image open"}
        </p>
        <div className="flex gap-2">
          <button
            onClick={() => setView("home")}
            className="flex items-center gap-2 rounded-lg bg-neutral-200 px-4 py-2 font-medium text-neutral-800 hover:bg-neutral-300 dark:bg-neutral-700 dark:text-white dark:hover:bg-neutral-600"
          >
            <Home size={18} /> Home
          </button>
          <button
            onClick={openAction.onClick}
            className="grad flex items-center gap-2 rounded-lg px-4 py-2 font-medium text-white hover:brightness-110"
          >
            <openAction.Icon size={18} /> {openAction.label}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-neutral-200 bg-white/80 px-3 py-1.5 text-sm backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-900/80">
        <TopButton title="Back (Backspace)" onClick={requestBack}>
          <ArrowLeft size={17} />
        </TopButton>
        <TopButton title="Home (H)" onClick={() => setView("home")}>
          <Home size={17} />
        </TopButton>
        <span className="ml-1 truncate font-medium">{current.name}</span>
        <span className="ml-2 shrink-0 text-neutral-500">
          {index + 1} / {files.length}
        </span>
        <div className="ml-auto flex items-center gap-1">
          {!isAndroid && (
            <>
              <Dropdown value={sort} options={SORT_OPTIONS} onChange={setSort} title="Sort order" />
              <div className="mx-1 h-5 w-px bg-neutral-300 dark:bg-neutral-700" />
              <TopButton title="Zoom out" onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z / 1.2))}>
                <ZoomOut size={17} />
              </TopButton>
              {zoomDraft === null ? (
                <button
                  title="Set zoom level (%)"
                  onClick={openZoomDraft}
                  className="w-14 rounded py-0.5 text-center text-xs text-neutral-400 transition-colors hover:bg-neutral-200 hover:text-neutral-700 dark:hover:bg-neutral-700 dark:hover:text-neutral-200"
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
                      setZoom(zoomAtOpenRef.current);
                      setZoomDraft(null);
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
                  className="w-14 rounded-md border border-neutral-300 bg-white py-0.5 text-center text-xs outline-none focus:border-fuchsia-400 dark:border-neutral-600 dark:bg-neutral-900 dark:focus:border-fuchsia-500"
                />
              )}
              <TopButton title="Zoom in" onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z * 1.2))}>
                <ZoomIn size={17} />
              </TopButton>
              <div className="mx-1 h-5 w-px bg-neutral-300 dark:bg-neutral-700" />
            </>
          )}
          <TopButton
            title={isFav ? "Unfavourite (F)" : "Favourite (F)"}
            onClick={() => toggleFavorite(current.path)}
          >
            <Heart size={17} className={isFav ? "fill-fuchsia-500 text-fuchsia-500" : ""} />
          </TopButton>
          <TopButton title={`Theme: ${theme}`} onClick={cycle}>
            <ThemeIcon size={17} />
          </TopButton>
          {!isAndroid && (
            <TopButton title="Open (O)" onClick={openPicker}>
              <FolderOpen size={17} />
            </TopButton>
          )}
          <TopButton title="Edit (E)" onClick={() => setEditing(true)}>
            <Pencil size={17} />
          </TopButton>
          <TopButton title="Delete (Del)" onClick={removeCurrent}>
            <Trash2 size={17} />
          </TopButton>
        </div>
      </div>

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
          setMenu({ x: e.clientX, y: e.clientY });
        }}
        style={{
          cursor: zoom > MIN_ZOOM ? (dragRef.current ? "grabbing" : "grab") : "default",
          ...gestures.handlers.style,
        }}
      >
        <div ref={trackRef} className="absolute inset-0">
          {slides.map(({ at, file }) => (
            <div
              key={file.path}
              className="absolute inset-0"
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
              <img
                ref={at === 0 ? imageRef : undefined}
                src={`${fileUrl(file.path)}?v=${version}`}
                alt={at === 0 ? file.name : ""}
                draggable={false}
                decoding="async"
                className="absolute inset-0 m-auto max-h-full max-w-full object-contain"
                style={
                  at === 0
                    ? {
                        transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                        // Easing a pinch is what made zooming feel like it was lagging behind
                        // the fingers: every move queued a 120ms animation to a target the
                        // next move had already replaced.
                        transition:
                          dragRef.current || gestures.active ? "none" : "transform 120ms ease-out",
                      }
                    : undefined
                }
              />
            </div>
          ))}
        </div>
        {/* Touch navigates by swiping, which is the same gesture these sit in the way of:
            they cover the edges of the photo where a swipe starts, and a tap that was meant
            as a swipe lands on one. The filmstrip below already shows where you are. */}
        {!isAndroid && index > 0 && (
          <NavChevron side="left" onClick={() => goByChevron(-1)}>
            <ChevronLeft size={28} />
          </NavChevron>
        )}
        {!isAndroid && index < files.length - 1 && (
          <NavChevron side="right" onClick={() => goByChevron(1)}>
            <ChevronRight size={28} />
          </NavChevron>
        )}
      </div>

      <div
        ref={stripRef}
        onScroll={onStripScroll}
        className="shrink-0 overflow-x-auto overflow-y-hidden border-t border-neutral-200 bg-white/80 py-2 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-900/80"
      >
        <div style={{ position: "relative", width: stripTotal, height: THUMB }}>
          {stripWindow.map((f, k) => {
            const i = stripFirst + k;
            return (
              <button
                key={f.path}
                onClick={() => {
                  setIndex(i);
                  resetView();
                }}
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
                    bust={version}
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
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-neutral-900/90 px-2.5 py-1 text-[11px] font-medium text-neutral-50 shadow-lg backdrop-blur-sm"
          style={{ left: Math.min(Math.max(thumbTip.x, 70), window.innerWidth - 70), top: thumbTip.y }}
        >
          {thumbTip.name}
        </div>
      )}

      {menu && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu(null);
          }}
        >
          <div
            className="absolute z-50 w-48 overflow-hidden rounded-lg border border-neutral-200 bg-white/90 py-1 text-sm shadow-xl backdrop-blur-md dark:border-neutral-700 dark:bg-neutral-800/90"
            style={{
              left: Math.min(menu.x, window.innerWidth - 200),
              top: Math.min(menu.y, window.innerHeight - 320),
            }}
          >
            <MenuItem
              icon={<Heart size={14} className={isFav ? "fill-fuchsia-500 text-fuchsia-500" : ""} />}
              onClick={() => toggleFavorite(current.path)}
            >
              {isFav ? "Unfavourite" : "Favourite"}
            </MenuItem>
            <MenuItem icon={<Pencil size={14} />} onClick={() => setEditing(true)}>
              Edit
            </MenuItem>
            {!isAndroid && (
              <MenuItem icon={<Copy size={14} />} onClick={copyImage}>
                Copy image
              </MenuItem>
            )}
            <MenuSep />
            <MenuItem
              icon={<ClipboardCopy size={14} />}
              onClick={() => navigator.clipboard.writeText(current.path)}
            >
              Copy file path
            </MenuItem>
            <MenuItem
              icon={<Folder size={14} />}
              onClick={() => navigator.clipboard.writeText(dirname(current.path))}
            >
              Copy folder path
            </MenuItem>
            {!isAndroid && (
              <>
                <MenuItem
                  icon={<ExternalLink size={14} />}
                  onClick={() => revealInExplorer(current.path)}
                >
                  Show in Explorer
                </MenuItem>
                <MenuItem icon={<AppWindow size={14} />} onClick={() => openWithDialog(current.path)}>
                  Open with…
                </MenuItem>
              </>
            )}
            <MenuSep />
            <MenuItem icon={<PenLine size={14} />} onClick={() => setRenaming(current.name)}>
              Rename
            </MenuItem>
            <MenuItem icon={<Trash2 size={14} />} danger onClick={removeCurrent}>
              Delete
            </MenuItem>
          </div>
        </div>
      )}

      {renaming !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
          onClick={() => setRenaming(null)}
        >
          <div
            className="w-96 rounded-xl border border-neutral-200 bg-white p-4 shadow-2xl dark:border-neutral-700 dark:bg-neutral-800"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="mb-3 text-sm font-medium">Rename image</p>
            <input
              autoFocus
              value={renaming}
              onChange={(e) => setRenaming(e.target.value)}
              onFocus={(e) => {
                const dot = e.target.value.lastIndexOf(".");
                e.target.setSelectionRange(0, dot > 0 ? dot : e.target.value.length);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") doRename();
                else if (e.key === "Escape") setRenaming(null);
                e.stopPropagation();
              }}
              className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-fuchsia-400 dark:border-neutral-600 dark:bg-neutral-900 dark:focus:border-fuchsia-500"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                onClick={() => setRenaming(null)}
                className="rounded-md bg-neutral-200 px-3 py-1.5 text-sm font-medium text-neutral-800 transition-all hover:bg-neutral-300 active:scale-95 dark:bg-neutral-700 dark:text-white dark:hover:bg-neutral-600"
              >
                Cancel
              </button>
              <button
                onClick={doRename}
                className="grad rounded-md px-3 py-1.5 text-sm font-medium text-white transition-all hover:brightness-110 active:scale-95"
              >
                Rename
              </button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <Editor
          file={current}
          onClose={() => setEditing(false)}
          onSaved={(savedPath) => {
            setEditing(false);
            setVersion((v) => v + 1);
            if (savedPath !== current.path) loadFile(savedPath);
          }}
        />
      )}
    </div>
  );
}

function DirCard(props: {
  dir: string;
  sort: SortKey;
  coverPx: number;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const [info, setInfo] = useState<{ cover?: string; count: number; bytes: number } | null>(null);
  const [thumb, setThumb] = useState<string>();
  const [ready, setReady] = useState(false);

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

  return (
    <button onClick={props.onOpen} className="group flex flex-col gap-2 text-left">
      <div
        className={`relative aspect-square w-full overflow-hidden rounded-2xl ${
          ready ? "" : "thumb-skeleton"
        }`}
      >
        {thumb ? (
          <img
            src={thumb}
            alt=""
            decoding="async"
            draggable={false}
            onLoad={() => setReady(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          ready && (
            <div className="flex h-full w-full items-center justify-center bg-neutral-100 text-neutral-300 dark:bg-neutral-800 dark:text-neutral-600">
              <ImageIcon size={32} />
            </div>
          )
        )}
        <span
          role="button"
          onClick={(e) => {
            e.stopPropagation();
            props.onRemove();
          }}
          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white/90 opacity-0 backdrop-blur transition-opacity hover:bg-black/70 group-hover:opacity-100"
          title="Remove from Home"
        >
          <X size={15} />
        </span>
      </div>
      <div className="min-w-0 px-0.5">
        <div className="truncate font-semibold" title={props.dir}>
          {basename(props.dir)}
        </div>
        <div className="text-sm text-neutral-500 dark:text-neutral-400">
          {info
            ? `${info.count} item${info.count === 1 ? "" : "s"}${
                info.bytes ? ` · ${formatSize(info.bytes)}` : ""
              }`
            : "…"}
        </div>
      </div>
    </button>
  );
}

function Thumb(props: {
  path: string;
  size: number;
  alt: string;
  className: string;
  bust?: number;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [src, setSrc] = useState("");
  const [near, setNear] = useState(false);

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

  useEffect(() => {
    if (!near) return;
    let live = true;
    // Deliberately not cleared first: size changes when the window is resized across a
    // bucket, and blanking every cell to its skeleton while the new copies are fetched
    // makes a drag-resize flash the whole grid. The old thumbnail stays until it is
    // replaced, which is also what an edited image wants.
    thumbnail(props.path, props.size)
      // SVG and AVIF have no decoder here, and an unreadable file should still try to paint.
      .catch(() => props.path)
      .then((p) => live && setSrc(fileUrl(p)));
    return () => {
      live = false;
    };
  }, [near, props.path, props.size, props.bust]);

  return (
    <img
      ref={ref}
      src={src || undefined}
      // A src-less img paints its alt text, which would flash filenames across the grid.
      alt={src ? props.alt : ""}
      decoding="async"
      draggable={false}
      onLoad={(e) => e.currentTarget.parentElement?.classList.remove("thumb-skeleton")}
      className={props.className}
    />
  );
}

// The grids hold their column count past the last breakpoint, so a cell is ~125px on a phone
// and over 300px in a maximised window on a wide monitor -- no single constant is sharp at
// both ends. The computed grid tracks are already the laid-out cell width, and thumbPx()
// buckets the result, so dragging a window edge settles on a couple of cache entries rather
// than one per pixel crossed.
function useCellPx(initial: number) {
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

function PhotoGrid(props: {
  items: { path: string; name: string }[];
  onOpen: (path: string) => void;
}) {
  const [ref, cellPx] = useCellPx(GRID_PX);
  return (
    <div
      ref={ref}
      className="grid grid-cols-3 gap-1.5 pb-8 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8"
    >
      {props.items.map((f) => (
        <button
          key={f.path}
          onClick={() => props.onOpen(f.path)}
          title={f.name}
          className="grid-item thumb-skeleton group relative aspect-square overflow-hidden rounded-lg"
        >
          <Thumb
            path={f.path}
            size={cellPx}
            alt={f.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
          />
        </button>
      ))}
    </div>
  );
}

function TrashGrid(props: {
  items: TrashEntry[];
  onRestore: (id: string) => void;
  onDelete: (entry: TrashEntry) => void;
}) {
  const [ref, cellPx] = useCellPx(GRID_PX);
  return (
    <div
      ref={ref}
      className="grid grid-cols-3 gap-1.5 pb-8 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8"
    >
      {props.items.map((e) => (
        <div
          key={e.id}
          title={e.name}
          className="grid-item thumb-skeleton group relative aspect-square overflow-hidden rounded-lg"
        >
          <Thumb
            path={e.trashed_path}
            size={cellPx}
            alt={e.name}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
            <button
              title="Restore"
              onClick={() => props.onRestore(e.id)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-neutral-800 transition-colors hover:bg-white"
            >
              <RotateCcw size={15} />
            </button>
            <button
              title="Delete permanently"
              onClick={() => props.onDelete(e)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-red-500/90 text-white transition-colors hover:bg-red-500"
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

type OpenAction = { Icon: LucideIcon; label: string; title: string; onClick: () => void };

function EmptyHint(props: { action: OpenAction; label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-16">
      <ImageIcon size={56} className="text-neutral-300 dark:text-neutral-600" />
      <p className="text-neutral-500 dark:text-neutral-400">{props.label}</p>
      <button
        onClick={props.action.onClick}
        className="grad flex items-center gap-2 rounded-lg px-4 py-2 font-medium text-white hover:brightness-110"
      >
        <props.action.Icon size={18} /> {props.action.label}
      </button>
    </div>
  );
}

function Pill(props: {
  active?: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={props.onClick}
      className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-medium transition-colors ${
        props.active
          ? "border-fuchsia-300 bg-fuchsia-50 text-fuchsia-700 dark:border-fuchsia-500/40 dark:bg-fuchsia-500/10 dark:text-fuchsia-300"
          : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
      }`}
    >
      {props.icon}
      {props.label}
    </button>
  );
}

function NavTab(props: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={props.onClick}
      className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition-colors ${
        props.active
          ? "text-fuchsia-600 dark:text-fuchsia-400"
          : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
      }`}
    >
      {props.icon}
      {props.label}
    </button>
  );
}

function MenuItem(props: {
  onClick: () => void;
  icon?: React.ReactNode;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={props.onClick}
      className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left transition-colors ${
        props.danger
          ? "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
          : "text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-700"
      }`}
    >
      <span className="opacity-70">{props.icon}</span>
      {props.children}
    </button>
  );
}

function MenuSep() {
  return <div className="my-1 h-px bg-neutral-200 dark:bg-neutral-700" />;
}

function About(props: { version: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.onClose]);

  return (
    <div
      onClick={props.onClose}
      className="app-insets fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-6 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
      >
        <div className="flex items-start gap-3">
          <div className="grad flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white">
            <ImageIcon size={24} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold leading-tight">Gallery</h2>
            <p className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
              {props.version ? `Version ${props.version}` : "Version unknown"}
            </p>
          </div>
          <button
            onClick={props.onClose}
            data-tip="Close"
            className="-mr-1 -mt-1 rounded-md p-1.5 text-neutral-500 transition-colors hover:bg-neutral-200 hover:text-black dark:hover:bg-neutral-700 dark:hover:text-white"
          >
            <X size={17} />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
          A fast, local photo viewer with a filmstrip and a built-in annotation editor. Your
          photos are read straight from your folders — nothing is uploaded, imported, or
          catalogued anywhere.
        </p>

        <dl className="mt-5 space-y-2 border-t border-neutral-200 pt-4 text-sm dark:border-neutral-800">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-neutral-500 dark:text-neutral-400">Made by</dt>
            <dd className="font-medium">Roji</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-neutral-500 dark:text-neutral-400">Built with</dt>
            <dd className="font-medium">Tauri v2 · React · Konva</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-neutral-500 dark:text-neutral-400">Licence</dt>
            <dd className="font-medium">MIT</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="shrink-0 text-neutral-500 dark:text-neutral-400">Source</dt>
            {/* Plain text, not a link: there is no opener plugin, and a webview has nowhere
                to send a target=_blank on Android. */}
            <dd className="select-text truncate font-medium">github.com/Roj2/gallery</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function TopButton(props: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      data-tip={props.title}
      onClick={props.onClick}
      className="rounded-md p-1.5 text-neutral-600 transition-all hover:bg-neutral-200 hover:text-black active:scale-90 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:hover:text-white"
    >
      {props.children}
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
      onClick={props.onClick}
      className={`nav-chevron absolute top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white/80 opacity-0 backdrop-blur transition-all hover:scale-110 hover:bg-black/70 hover:text-white focus-visible:opacity-100 active:scale-95 group-hover:opacity-100 ${
        props.side === "left" ? "left-3" : "right-3"
      }`}
    >
      {props.children}
    </button>
  );
}
