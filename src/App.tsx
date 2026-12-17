import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AppWindow,
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowSquareOut,
  ArrowsDownUp,
  CaretLeft,
  CaretRight,
  ClipboardText,
  Copy,
  DotsThree,
  FilmStrip,
  Folder,
  FolderOpen,
  Heart,
  House,
  Image as ImageIcon,
  ImageBroken,
  Info,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Monitor,
  Moon,
  PencilSimple,
  PencilSimpleLine,
  SquaresFour,
  Star,
  Sun,
  Trash,
  X,
  type Icon,
} from "@phosphor-icons/react";
import {
  basename,
  deleteTrashItem,
  dirname,
  directUrl,
  emptyTrash,
  fileUrl,
  formatSize,
  getCliFile,
  IMAGE_EXT_FILTER,
  isVector,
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
  viewableUrl,
  type TrashEntry,
} from "./api";
import { usePlatform } from "./platform";
import { useImageGestures } from "./gestures";
import { requestBack, useBackHandler } from "./back";
import StorageGate from "./android/StorageGate";
import { askConfirm, showError } from "./dialogs";
import { Dropdown, type DropdownOption } from "./Dropdown";
import Editor from "./Editor";
import { setLightSystemBars } from "./insets";
import { FolderGrid } from "./FolderGrid";
import { Licenses } from "./Licenses";
import { Sheet, SheetItem } from "./Sheet";
import { sortFiles, type SortKey } from "./sort";
import { Thumb, thumbPx } from "./Thumb";
import { useUpdater } from "./updater";

type Theme = "system" | "light" | "dark";
const THEME_ORDER: Theme[] = ["system", "light", "dark"];
const THEME_ICONS = { system: Monitor, light: Sun, dark: Moon };

const SORT_OPTIONS: DropdownOption<SortKey>[] = [
  { value: "date-desc", label: "Newest first" },
  { value: "date-asc", label: "Oldest first" },
  { value: "name-asc", label: "Name (A→Z)" },
  { value: "name-desc", label: "Name (Z→A)" },
  { value: "size-desc", label: "Largest first" },
  { value: "size-asc", label: "Smallest first" },
];

const THUMB = 64;
const STRIDE = 70;
const STRIP_PAD = 8;
const STRIP_BUFFER = 6;
// Longer than the OS double-click threshold, so the second of two fast chevron clicks
// cannot also register as a zoom gesture.
const NAV_ZOOM_GUARD_MS = 500;
// Stands in for the width / height of a photo that failed to load.
const BROKEN = -1;
const MIN_ZOOM = 1;
const MAX_ZOOM = 10;
// Breathing room between slides, so a swipe reads as two separate photos passing rather than
// one wide image sliding across.
const SLIDE_GAP = 24;
const THUMB_PX = thumbPx(THUMB);
// Starting points for the grids until they have measured themselves: a phone at 3 columns
// and a folder card at 2.
const GRID_PX = thumbPx(125);
const COVER_PX = thumbPx(185);

function useTheme() {
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem("theme") as Theme) || "system"
  );
  useEffect(() => {
    localStorage.setItem("theme", theme);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", dark);
      setLightSystemBars(!dark);
    };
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
// Two ways to browse a folder. "grid": folder, grid, photo, with Back going up one level at a
// time. "strip": straight to a photo with the filmstrip under it, and no grid in between.
type BrowseMode = "grid" | "strip";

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
  const [savedMode, setSavedMode] = useState(() => localStorage.getItem("folderLayout"));
  const [showGrid, setShowGrid] = useState(false);
  // Opened from Home's Photos or Favourites tab, which is then where Back returns to.
  const [fromHomeTab, setFromHomeTab] = useState(false);
  const [homeSheet, setHomeSheet] = useState<{ dir: string } | { trash: TrashEntry } | null>(null);
  const [emptyDirs, setEmptyDirs] = useState<ReadonlySet<string>>(() => new Set());
  const markEmpty = useCallback(
    (d: string, empty: boolean) =>
      setEmptyDirs((prev) => {
        if (prev.has(d) === empty) return prev;
        const next = new Set(prev);
        if (empty) next.add(d);
        else next.delete(d);
        return next;
      }),
    []
  );
  const homeScrollRef = useRef<HTMLDivElement>(null);
  const homePlaces = useRef<Partial<Record<HomeTab, number>>>({});
  const gridPlace = useRef({ dir: "", top: 0 });
  const [sort, setSort] = useState<SortKey>(
    () => (localStorage.getItem("sort") as SortKey) || "date-desc"
  );
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [thumbTip, setThumbTip] = useState<{ name: string; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [appVersion, setAppVersion] = useState("");
  const [about, setAbout] = useState(false);
  // Photos that have finished loading, with their width / height.
  const [loadedSrcs, setLoadedSrcs] = useState<ReadonlyMap<string, number>>(() => new Map());
  const markLoaded = (src: string, ratio = 1) =>
    setLoadedSrcs((prev) => (prev.has(src) ? prev : new Map(prev).set(src, ratio)));
  const [converted, setConverted] = useState<Record<string, string>>({});
  useEffect(() => {
    setLoadedSrcs(new Map());
    setConverted({});
  }, [dir]);
  const [zoom, setZoom] = useState(1);
  const [zoomDraft, setZoomDraft] = useState<string | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const zoomEscRef = useRef(false);
  const zoomAtOpenRef = useRef(1);
  const { isAndroid, isWindows, storageGranted, refresh: refreshPlatform } = usePlatform();
  const mode: BrowseMode = savedMode ? (savedMode === "grid" ? "grid" : "strip") : isAndroid ? "grid" : "strip";
  const updater = useUpdater(isWindows);
  const modeRef = useRef(mode);
  modeRef.current = mode;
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
    async (filePath: string, stay = false) => {
      const d = dirname(filePath);
      const imgs = sortFiles(await listImages(d), sortRef.current);
      const i = imgs.findIndex((f) => f.path === filePath);
      setFiles(imgs);
      setDir(d);
      setIndex(i >= 0 ? i : 0);
      setEditing(false);
      resetView();
      recordDir(d);
      if (!stay) setShowGrid(false);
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
      setShowGrid(modeRef.current === "grid");
      setView("viewer");
    },
    [recordDir]
  );

  const switchMode = useCallback((m: BrowseMode) => {
    localStorage.setItem("folderLayout", m);
    setSavedMode(m);
    setFromHomeTab(false);
    setShowGrid(m === "grid");
    resetView();
  }, []);

  const openFromGrid = useCallback((i: number) => {
    setIndex(i);
    setShowGrid(false);
    resetView();
  }, []);

  const openFromHomeTab = useCallback(
    (path: string) => {
      setFromHomeTab(true);
      loadFile(path);
    },
    [loadFile]
  );

  const backToGrid = view === "viewer" && mode === "grid" && !showGrid && !fromHomeTab;

  useEffect(() => {
    if (view === "home") setFromHomeTab(false);
  }, [view]);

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
      showError("Couldn't restore the photo", err);
    }
  }, []);

  const doDeletePermanent = useCallback(async (entry: TrashEntry) => {
    const ok = await askConfirm({
      title: `Delete "${entry.name}"?`,
      body: "This deletes the photo for good. It can't be undone.",
      action: "Delete",
      danger: true,
    });
    if (!ok) return;
    await deleteTrashItem(entry.id);
    setTrashItems((prev) => prev?.filter((t) => t.id !== entry.id) ?? prev);
  }, []);

  const doEmptyTrash = useCallback(async () => {
    const ok = await askConfirm({
      title: "Empty Trash?",
      body: "This deletes everything in Trash for good. It can't be undone.",
      action: "Empty Trash",
      danger: true,
    });
    if (!ok) return;
    await emptyTrash();
    setTrashItems([]);
  }, []);

  useEffect(() => {
    getCliFile().then((f) => {
      if (f) loadFile(f);
    });
    const unlisten = listen<string>("open-file", (e) => {
      setFromHomeTab(false);
      loadFile(e.payload);
    });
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
    listTrash()
      .then((t) => live && setTrashItems(t))
      .catch(() => live && setTrashItems([]));
    return () => {
      live = false;
    };
  }, [view, homeTab]);

  useLayoutEffect(() => {
    const el = homeScrollRef.current;
    if (el) el.scrollTop = homePlaces.current[homeTab] ?? 0;
  }, [view, homeTab, photos, trashItems]);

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
    if (typeof f !== "string") return;
    setFromHomeTab(false);
    await loadFile(f);
  }, [loadFile]);

  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const toastTimer = useRef(0);
  const notify = useCallback((text: string, undo?: () => void) => {
    setToast({ text, undo });
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), undo ? 6000 : 1600);
  }, []);

  const undoTrash = useCallback(
    async (path: string) => {
      setToast(null);
      try {
        const entry = (await listTrash()).find((t) => t.original_path === path);
        if (entry) await loadFile(await restoreTrash(entry.id), true);
      } catch (err) {
        showError("Couldn't restore the photo", err);
      }
    },
    [loadFile]
  );

  const removing = useRef(false);
  const removeCurrent = useCallback(async () => {
    if (!current || removing.current) return;
    removing.current = true;
    try {
      await trashImage(current.path);
    } catch (err) {
      showError("Couldn't move the photo to Trash", err);
      return;
    } finally {
      removing.current = false;
    }
    notify("Moved to Trash", () => undoTrash(current.path));
    setFiles((fs) => {
      const next = fs.filter((f) => f.path !== current.path);
      setIndex((i) => Math.min(i, Math.max(0, next.length - 1)));
      return next;
    });
    resetView();
  }, [current, notify, undoTrash]);

  const copyImage = useCallback(async () => {
    if (!current) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      viewableUrl(current.path).then((url) => (img.src = url), rej);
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
      await loadFile(newPath, true);
    } catch (err) {
      showError("Couldn't rename the photo", err);
    }
  }, [current, renaming, loadFile]);

  const copyText = useCallback(
    (text: string, done: string) =>
      navigator.clipboard.writeText(text).then(
        () => notify(done),
        () => notify("Couldn't copy to the clipboard")
      ),
    [notify]
  );
  const copyFilePath = useCallback(
    () => current && copyText(current.path, "File path copied"),
    [current, copyText]
  );
  const copyFolderPath = useCallback(
    () => current && copyText(dirname(current.path), "Folder path copied"),
    [current, copyText]
  );
  const copyImageNotify = useCallback(
    () => copyImage().then(() => notify("Image copied"), () => notify("Couldn't copy the image")),
    [copyImage, notify]
  );

  useEffect(() => {
    if (view !== "viewer" || editing || renaming !== null || zoomDraft !== null) return;
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      // Combinations first: the bare-letter shortcuts below would otherwise also fire for
      // Ctrl+Shift+E and the like.
      if (e.ctrlKey || e.altKey || e.metaKey) {
        if (!current || !e.ctrlKey || e.metaKey) return;
        const combo = `${e.shiftKey ? "shift+" : ""}${e.altKey ? "alt+" : ""}${k}`;
        const run: Record<string, () => unknown> = {
          c: copyImageNotify,
          "shift+c": copyFilePath,
          "alt+c": copyFolderPath,
          ...(isAndroid
            ? {}
            : {
                "shift+e": () => revealInExplorer(current.path),
                "shift+o": () => openWithDialog(current.path),
              }),
        };
        if (run[combo]) {
          e.preventDefault();
          setMenu(null);
          run[combo]();
        }
        return;
      }
      if (k === "o") openPicker();
      else if (k === "h") setView("home");
      else if (k === "g" && current) switchMode(mode === "grid" ? "strip" : "grid");
      else if (e.key === "Backspace") requestBack();
      else if (e.key === "Escape") {
        if (menu) setMenu(null);
        else resetView();
      }
      // One press, one photo: there is no question asked, so a held key must not run on.
      else if (e.key === "Delete") {
        if (!e.repeat) removeCurrent();
      }
      else if (k === "e" && current) setEditing(true);
      else if (k === "f" && current) toggleFavorite(current.path);
      else if (e.key === "F2" && current) setRenaming(current.name);
      // Moving between photos: the grid has its own arrow keys.
      else if (showGrid) return;
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "Home") { setIndex(0); resetView(); }
      else if (e.key === "End") { setIndex(Math.max(0, files.length - 1)); resetView(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, editing, renaming, zoomDraft, go, removeCurrent, openPicker, current, files.length, toggleFavorite, isAndroid, showGrid, mode, menu, switchMode, copyImageNotify, copyFilePath, copyFolderPath]);

  useEffect(() => {
    if (view !== "viewer") return;
    const el = stripRef.current;
    if (!el) return;
    const measure = () => setStripW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view, showGrid, mode]);

  useEffect(() => {
    const el = stripRef.current;
    if (!el || !files.length) return;
    const left = Math.max(0, STRIP_PAD + index * STRIDE + THUMB / 2 - el.clientWidth / 2);
    // Smooth-scrolling across hundreds of thumbnails animates for seconds and lands long after
    // the photo has changed; only the short hops of stepping through a folder are worth easing.
    const behavior = Math.abs(left - el.scrollLeft) > el.clientWidth ? "auto" : "smooth";
    el.scrollTo({ left, behavior });
  }, [index, files.length, showGrid, mode]);

  // ponytail: 2s dir poll; swap for a notify-based file watcher if folders get huge
  useEffect(() => {
    if (view !== "viewer" || !dir || editing) return;
    const check = async () => {
      const raw = await listImages(dir).catch(() => null);
      if (!raw) return;
      const imgs = sortFiles(raw, sortRef.current);
      const prev = filesRef.current;
      // Bail out here, not inside a setFiles updater. An updater that returns the
      // previous value still queues an update whose closure pins this listing, and
      // React only drains that queue on its next render — so an idle window grew by
      // one whole listing every tick until the renderer hit V8's heap cap.
      // mtime and size are compared too: an image edited in place by another app keeps its
      // path, and the viewer and thumbnails only reload because their URLs carry modified_ms.
      const same = (p: ImageFile, q: ImageFile) =>
        p.path === q.path && p.modified_ms === q.modified_ms && p.size === q.size;
      if (prev.length === imgs.length && prev.every((p, i) => same(p, imgs[i]))) return;
      const ni = imgs.findIndex((f) => f.path === curPathRef.current);
      setFiles(imgs);
      setIndex(ni >= 0 ? ni : Math.min(indexRef.current, Math.max(0, imgs.length - 1)));
    };
    const t = setInterval(check, 2000);
    // Coming back from the app the photo was edited in should not wait out the interval.
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
    };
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
    if (homeSheet) {
      setHomeSheet(null);
      return true;
    }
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
      if (backToGrid) {
        setShowGrid(true);
        resetView();
      } else setView("home");
      return true;
    }
    if (homeTab !== HOME_TAB_DEFAULT) {
      setHomeTab(HOME_TAB_DEFAULT);
      return true;
    }
    return false;
  });

  const openAction = isAndroid
    ? { Icon: ArrowClockwise, label: "Scan for photos", title: "Rescan for photos", onClick: rescanFolders }
    : { Icon: FolderOpen, label: "Open Image", title: "Open image (O)", onClick: openPicker };

  const ThemeIcon = THEME_ICONS[theme];
  // The neighbours are mounted, not just prefetched: they are what a swipe drags into view,
  // and having them already decoded is also what stops a chevron or arrow key from flashing
  // an empty frame while the next photo is read off disk.
  const slides = ([-1, 0, 1] as const)
    .flatMap((at) => {
      const file = files[index + at];
      if (!file) return [];
      const key = `${file.path}?v=${file.modified_ms}`;
      const url = directUrl(file.path);
      return [{ at, file, key, src: url ? `${url}?v=${file.modified_ms}` : converted[key] }];
    });
  const toConvert = view === "viewer" ? slides.filter((s) => !s.src).map((s) => s.key).join("\n") : "";

  useEffect(() => {
    for (const key of toConvert ? toConvert.split("\n") : [])
      viewableUrl(key.replace(/\?v=\d+$/, ""))
        .catch((err) => {
          console.warn("cannot convert", key, err);
          return "data:,";
        })
        .then((url) => setConverted((prev) => ({ ...prev, [key]: url })));
  }, [toConvert]);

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

  const toastView = toast && (
    <div
      role="status"
      className="toast fixed bottom-24 left-1/2 z-[60] flex -translate-x-1/2 items-center whitespace-nowrap rounded-full bg-chip pl-4 pr-1 text-[13px] font-medium text-white shadow-pop"
    >
      <span className="py-2 pr-3">{toast.text}</span>
      {toast.undo && (
        <button
          onClick={toast.undo}
          className="toast-action h-8 rounded-full px-3 font-semibold text-fuchsia-300 transition-colors hover:bg-white/10"
        >
          Undo
        </button>
      )}
    </div>
  );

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
          <div className="flex items-baseline gap-2 pl-1">
            {isAndroid && <span className="text-[17px] font-semibold">Gallery</span>}
            <span className="text-xs tabular-nums text-muted">{appVersion && `v${appVersion}`}</span>
          </div>
          <div className="flex items-center gap-1">
            {updater.update && (
              <button
                onClick={() => updater.install(updater.update!)}
                disabled={updater.progress !== null}
                className="btn btn-accent mr-2 h-7 rounded-full px-3 text-xs tabular-nums"
              >
                {updater.progress === null
                  ? `Update to ${updater.update.version}`
                  : `Downloading ${updater.progress}%`}
              </button>
            )}
            <TopButton title="About Gallery" onClick={() => setAbout(true)}>
              <Info size={isAndroid ? 22 : 17} />
            </TopButton>
            <TopButton title={`Theme: ${theme}`} onClick={cycle}>
              <ThemeIcon size={isAndroid ? 22 : 17} />
            </TopButton>
            <TopButton title={openAction.title} onClick={openAction.onClick}>
              <openAction.Icon size={isAndroid ? 22 : 17} />
            </TopButton>
          </div>
        </div>

        <div
          ref={homeScrollRef}
          onScroll={(e) => {
            homePlaces.current[homeTab] = e.currentTarget.scrollTop;
          }}
          className="flex-1 overflow-y-auto overflow-x-hidden px-4"
        >
          <div className="grid grid-cols-2 gap-3 pt-1">
            <Pill
              active={homeTab === "favourites"}
              icon={<Star size={18} weight={homeTab === "favourites" ? "fill" : "regular"} />}
              label="Favourites"
              onClick={() => setHomeTab("favourites")}
            />
            <Pill
              active={homeTab === "trash"}
              icon={<Trash size={18} />}
              label="Trash"
              onClick={() => setHomeTab("trash")}
            />
          </div>

          <div
            className={`flex justify-between gap-3 ${
              isAndroid ? "min-h-[76px] items-center pb-2 pt-4" : "items-center py-3"
            }`}
          >
            <h1 className={isAndroid ? "large-title" : "text-lg font-semibold"}>{label}</h1>
            {showSort && (
              <Dropdown value={sort} options={SORT_OPTIONS} onChange={setSort} title="Sort order" />
            )}
            {homeTab === "trash" && trashItems && trashItems.length > 0 && (
              <button
                onClick={doEmptyTrash}
                className="btn btn-danger h-8 px-3 text-xs"
              >
                Empty trash
              </button>
            )}
          </div>

          {homeTab === "folders" && recentDirs.every((d) => emptyDirs.has(d)) && (
            <EmptyHint action={openAction} label="No folders yet" />
          )}
          {homeTab === "folders" && (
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
                    onEmpty={markEmpty}
                    onOpen={() => loadDir(d)}
                    onRemove={() => removeRecent(d)}
                    onHold={isAndroid ? () => setHomeSheet({ dir: d }) : undefined}
                  />
                ))}
              </div>
          )}

          {homeTab === "photos" &&
            (photos === null ? (
              <SkeletonGrid touch={isAndroid} />
            ) : photos.length ? (
              <PhotoGrid items={sortFiles(photos, sort)} touch={isAndroid} onOpen={openFromHomeTab} />
            ) : (
              <EmptyHint action={openAction} label="No photos yet" />
            ))}

          {homeTab === "favourites" &&
            (favItems.length ? (
              <PhotoGrid items={favItems} touch={isAndroid} onOpen={openFromHomeTab} />
            ) : (
              <EmptyNote icon={Star}>
                No favourites yet. {isAndroid ? "Tap" : "Click"} the heart on a photo to keep it here.
              </EmptyNote>
            ))}

          {homeTab === "trash" &&
            (trashItems === null ? (
              <SkeletonGrid touch={isAndroid} />
            ) : trashItems.length ? (
              <TrashGrid
                items={trashItems}
                touch={isAndroid}
                onPick={(trash) => setHomeSheet({ trash })}
                onRestore={doRestore}
                onDelete={doDeletePermanent}
              />
            ) : (
              <EmptyNote icon={Trash}>Trash is empty.</EmptyNote>
            ))}
        </div>

        <div className="bar flex border-t">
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

        {about && (
          <About
            version={appVersion}
            onCheckUpdates={isWindows ? updater.checkNow : undefined}
            onClose={() => setAbout(false)}
          />
        )}
        {homeSheet && "trash" in homeSheet && (
          <Sheet
            label="Trash options"
            onClose={() => setHomeSheet(null)}
            header={
              <SheetTitle
                title={homeSheet.trash.name}
                detail={`Deleted ${new Date(homeSheet.trash.deleted_ms).toLocaleDateString([], { dateStyle: "medium" })}`}
              />
            }
          >
            <SheetItem
              icon={<ArrowCounterClockwise size={22} />}
              onClick={() => doRestore(homeSheet.trash.id)}
            >
              Restore
            </SheetItem>
            <SheetItem icon={<Trash size={22} />} danger onClick={() => doDeletePermanent(homeSheet.trash)}>
              Delete permanently
            </SheetItem>
          </Sheet>
        )}
        {homeSheet && "dir" in homeSheet && (
          <Sheet
            label="Folder options"
            onClose={() => setHomeSheet(null)}
            header={<SheetTitle title={basename(homeSheet.dir)} detail={homeSheet.dir} />}
          >
            <SheetItem icon={<FolderOpen size={22} />} onClick={() => loadDir(homeSheet.dir)}>
              Open
            </SheetItem>
            <SheetItem icon={<X size={22} />} onClick={() => removeRecent(homeSheet.dir)}>
              Remove from Home
            </SheetItem>
          </Sheet>
        )}
        {toastView}
      </div>
    );
  }

  if (!current) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <ImageIcon size={64} weight="thin" className="text-muted" />
        <p className="text-muted">
          {dir ? "No images in this folder" : "No image open"}
        </p>
        <div className="flex gap-2">
          <button
            onClick={() => setView("home")}
            className="btn btn-gray"
          >
            <House size={18} /> Home
          </button>
          <button
            onClick={openAction.onClick}
            className="btn btn-accent"
          >
            <openAction.Icon size={18} /> {openAction.label}
          </button>
        </div>
      </div>
    );
  }

  const overlays = (
    <>
      {menu && !isAndroid && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu(null);
          }}
        >
          <div
            className="menu dropdown-menu absolute z-50 w-64"
            style={{
              left: Math.min(menu.x, window.innerWidth - 264),
              top: Math.min(menu.y, window.innerHeight - 320),
            }}
          >
            <MenuItem
              icon={<Heart size={14} weight={isFav ? "fill" : "regular"} className={isFav ? "text-fuchsia-500" : ""} />}
              onClick={() => toggleFavorite(current.path)}
              shortcut="F"
            >
              {isFav ? "Unfavourite" : "Favourite"}
            </MenuItem>
            <MenuItem icon={<PencilSimple size={14} />} onClick={() => setEditing(true)} shortcut="E">
              Edit
            </MenuItem>
            <MenuItem icon={<Copy size={14} />} onClick={copyImageNotify} shortcut="Ctrl+C">
              Copy image
            </MenuItem>
            <MenuSep />
            <MenuItem
              icon={<ClipboardText size={14} />}
              onClick={copyFilePath}
              shortcut="Ctrl+Shift+C"
            >
              Copy file path
            </MenuItem>
            <MenuItem
              icon={<Folder size={14} />}
              onClick={copyFolderPath}
              shortcut="Ctrl+Alt+C"
            >
              Copy folder path
            </MenuItem>
            <MenuItem
              icon={<ArrowSquareOut size={14} />}
              onClick={() => revealInExplorer(current.path)}
              shortcut="Ctrl+Shift+E"
            >
              Show in Explorer
            </MenuItem>
            <MenuItem
              icon={<AppWindow size={14} />}
              onClick={() => openWithDialog(current.path)}
              shortcut="Ctrl+Shift+O"
            >
              Open with…
            </MenuItem>
            <MenuSep />
            <MenuItem
              icon={<PencilSimpleLine size={14} />}
              onClick={() => setRenaming(current.name)}
              shortcut="F2"
            >
              Rename
            </MenuItem>
            <MenuItem icon={<Trash size={14} />} danger onClick={removeCurrent} shortcut="Del">
              Delete
            </MenuItem>
          </div>
        </div>
      )}

      {menu && isAndroid && (
        <Sheet
          label="Photo options"
          onClose={() => setMenu(null)}
          header={
            <SheetTitle
              title={current.name}
              detail={`${formatSize(current.size)} · ${new Date(current.modified_ms).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`}
            />
          }
        >
          <SheetItem icon={<PencilSimple size={22} />} onClick={() => setEditing(true)}>
            Edit
          </SheetItem>
          <SheetItem icon={<PencilSimpleLine size={22} />} onClick={() => setRenaming(current.name)}>
            Rename
          </SheetItem>
          <div className="mx-6 my-1 h-px bg-separator" />
          <SheetItem icon={<ClipboardText size={22} />} onClick={copyFilePath}>
            Copy file path
          </SheetItem>
          <SheetItem icon={<Folder size={22} />} onClick={copyFolderPath}>
            Copy folder path
          </SheetItem>
          <div className="mx-6 my-1 h-px bg-separator" />
          <SheetItem icon={<Trash size={22} />} danger onClick={removeCurrent}>
            Delete
          </SheetItem>
        </Sheet>
      )}

      {renaming !== null && (
        <div className="dialog-wrap centred" onClick={() => setRenaming(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rename-title"
            className={`dialog ${isAndroid ? "max-w-md px-5 pb-3 pt-6" : "max-w-sm p-5"}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="rename-title" className="mb-4 text-[17px] font-semibold">
              Rename photo
            </h2>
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
              aria-label="File name"
              className={`field-outlined w-full ${isAndroid ? "h-14 text-base" : "h-10 text-sm"}`}
            />
            <div className={`flex justify-end gap-2 ${isAndroid ? "mt-3" : "mt-4"}`}>
              <button
                onClick={() => setRenaming(null)}
                className={isAndroid ? "btn-text" : "btn btn-gray"}
              >
                Cancel
              </button>
              <button
                onClick={doRename}
                disabled={!renaming.trim()}
                className={isAndroid ? "btn-text btn-text-accent" : "btn btn-accent"}
              >
                Rename
              </button>
            </div>
          </div>
        </div>
      )}

      {toastView}

      {editing && (
        <Editor
          file={current}
          onClose={() => setEditing(false)}
          onSaved={(savedPath) => loadFile(savedPath, true).catch(() => setEditing(false))}
        />
      )}
    </>
  );

  if (showGrid)
    return (
      <div className="flex h-full flex-col">
        <div
          className={
            isAndroid
              ? "flex shrink-0 items-center px-1.5 py-1"
              : "bar flex items-center gap-1 border-b px-2 py-1.5 text-sm"
          }
        >
          <TopButton title="Back (Backspace)" onClick={requestBack}>
            <ArrowLeft size={isAndroid ? 22 : 17} />
          </TopButton>
          <div className={isAndroid ? "min-w-0 flex-1 px-2" : "ml-1 flex min-w-0 items-baseline gap-2"}>
            <h1 className={`truncate font-semibold ${isAndroid ? "text-[17px] leading-tight" : ""}`}>
              {basename(dir)}
            </h1>
            <div className="shrink-0 text-xs tabular-nums text-muted">
              {files.length.toLocaleString()} items · {formatSize(files.reduce((a, f) => a + f.size, 0))}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <Dropdown
              value={sort}
              options={SORT_OPTIONS}
              onChange={setSort}
              title="Sort"
              icon={<ArrowsDownUp size={isAndroid ? 22 : 17} />}
            />
            <TopButton title="Filmstrip view (G)" onClick={() => switchMode("strip")}>
              <FilmStrip size={isAndroid ? 22 : 17} />
            </TopButton>
            {!isAndroid && (
              <>
                <TopButton title={`Theme: ${theme}`} onClick={cycle}>
                  <ThemeIcon size={17} />
                </TopButton>
                <TopButton title="Open (O)" onClick={openPicker}>
                  <FolderOpen size={17} />
                </TopButton>
              </>
            )}
          </div>
        </div>
        <FolderGrid
          files={files}
          index={index}
          touch={isAndroid}
          dir={dir}
          place={gridPlace}
          keys={!editing && renaming === null && !menu}
          onMenu={(i, x, y) => {
            setIndex(i);
            setMenu({ x, y });
          }}
          onSelect={setIndex}
          onOpen={openFromGrid}
        />
        {overlays}
      </div>
    );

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
            <TopButton title="Grid view" onClick={() => switchMode("grid")}>
              <SquaresFour size={22} />
            </TopButton>
          )}
          <TopButton title="More" onClick={() => setMenu({ x: 0, y: 0 })}>
            <DotsThree size={26} weight="bold" />
          </TopButton>
        </div>
      ) : (
        <div className="bar flex items-center gap-1 border-b px-2 py-1.5 text-sm">
          {mode === "grid" && (
            <TopButton title={`Back to ${backToGrid ? "grid" : "Home"} (Backspace)`} onClick={requestBack}>
              <ArrowLeft size={17} />
            </TopButton>
          )}
          <TopButton title="Home (H)" onClick={() => setView("home")}>
            <House size={17} />
          </TopButton>
          <span className="ml-1 truncate font-semibold">{current.name}</span>
          <span className="ml-2 shrink-0 tabular-nums text-muted">
            {index + 1} / {files.length}
          </span>
          <div className="ml-auto flex items-center gap-1">
            <TopButton
              title={mode === "grid" ? "Filmstrip view (G)" : "Grid view (G)"}
              onClick={() => switchMode(mode === "grid" ? "strip" : "grid")}
            >
              {mode === "grid" ? <FilmStrip size={17} /> : <SquaresFour size={17} />}
            </TopButton>
            <Dropdown
              value={sort}
              options={SORT_OPTIONS}
              onChange={setSort}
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
                className="field h-7 w-14 px-1 text-center text-xs tabular-nums"
              />
            )}
            <TopButton title="Zoom in" onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z * 1.2))}>
              <MagnifyingGlassPlus size={17} />
            </TopButton>
            <div className="mx-1 h-5 w-px bg-separator" />
            <TopButton
              title={isFav ? "Unfavourite (F)" : "Favourite (F)"}
              onClick={() => toggleFavorite(current.path)}
            >
              <Heart size={17} weight={isFav ? "fill" : "regular"} className={isFav ? "text-fuchsia-500" : ""} />
            </TopButton>
            <TopButton title={`Theme: ${theme}`} onClick={cycle}>
              <ThemeIcon size={17} />
            </TopButton>
            <TopButton title="Open (O)" onClick={openPicker}>
              <FolderOpen size={17} />
            </TopButton>
            <TopButton title="Edit (E)" onClick={() => setEditing(true)}>
              <PencilSimple size={17} />
            </TopButton>
            <TopButton title="Delete (Del)" onClick={removeCurrent}>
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
          setMenu({ x: e.clientX, y: e.clientY });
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
        <div
          ref={stripRef}
          onScroll={onStripScroll}
          className={`shrink-0 overflow-x-auto overflow-y-hidden py-2 ${isAndroid ? "" : "bar border-t"}`}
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
                      bust={f.modified_ms}
                      className="h-full w-full rounded object-cover"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {isAndroid && (
        <div className="flex shrink-0 px-2 pb-1 pt-1">
          <ActionTab
            icon={<Heart size={22} weight={isFav ? "fill" : "regular"} className={isFav ? "text-fuchsia-500" : ""} />}
            label="Favourite"
            pressed={isFav}
            onClick={() => toggleFavorite(current.path)}
          />
          <ActionTab icon={<PencilSimple size={22} />} label="Edit" onClick={() => setEditing(true)} />
          <ActionTab
            icon={<PencilSimpleLine size={22} />}
            label="Rename"
            onClick={() => setRenaming(current.name)}
          />
          <ActionTab icon={<Trash size={22} />} label="Delete" onClick={removeCurrent} />
        </div>
      )}

      {thumbTip && (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-chip px-2.5 py-1 text-[11px] font-medium text-white shadow-pop"
          style={{ left: Math.min(Math.max(thumbTip.x, 70), window.innerWidth - 70), top: thumbTip.y }}
        >
          {thumbTip.name}
        </div>
      )}

      {overlays}
    </div>
  );
}

type DirInfo = { cover?: string; count: number; bytes: number };
// Last known contents of each folder card, shown while it is listed again, so coming back to
// Home does not blink every card to its skeleton.
const dirCards = new Map<string, { info: DirInfo; thumb?: string }>();

function SheetTitle(props: { title: string; detail: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[17px] font-semibold">{props.title}</div>
      <div className="truncate text-[13px] text-muted">{props.detail}</div>
    </div>
  );
}

function DirCard(props: {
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

// The phone's grids run edge to edge, like the folder grid.
const gridClass = (touch: boolean) =>
  touch
    ? "-mx-4 grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-0.5 pb-8"
    : "grid grid-cols-3 gap-1.5 pb-8 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8";

function SkeletonGrid(props: { touch: boolean }) {
  return (
    <div aria-busy="true" className={gridClass(props.touch)}>
      {Array.from({ length: 24 }, (_, i) => (
        <div key={i} className={`thumb-skeleton aspect-square ${props.touch ? "" : "rounded-lg"}`} />
      ))}
    </div>
  );
}

function PhotoGrid(props: {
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

function TrashGrid(props: {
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

function EmptyNote(props: { icon: Icon; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-16 text-center text-sm text-muted">
      <props.icon size={48} weight="thin" />
      <p>{props.children}</p>
    </div>
  );
}

type OpenAction = { Icon: Icon; label: string; title: string; onClick: () => void };

function EmptyHint(props: { action: OpenAction; label: string }) {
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

function Pill(props: {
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

function NavTab(props: {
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

function MenuItem(props: {
  onClick: () => void;
  icon?: React.ReactNode;
  danger?: boolean;
  shortcut?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={props.onClick}
      className={`menu-item ${props.danger ? "!text-danger hover:!bg-danger-soft" : ""}`}
    >
      <span className={props.danger ? "" : "text-muted"}>{props.icon}</span>
      {props.children}
      {props.shortcut && (
        <kbd className="ml-auto pl-4 font-sans text-[11px] text-muted">{props.shortcut}</kbd>
      )}
    </button>
  );
}

function MenuSep() {
  return <div className="mx-2 my-1 h-px bg-separator" />;
}

function About(props: {
  version: string;
  onCheckUpdates?: () => Promise<void>;
  onClose: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const [licenses, setLicenses] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.onClose]);

  return (
    <div onClick={props.onClose} className="dialog-wrap">
      <div onClick={(e) => e.stopPropagation()} className="dialog max-w-sm p-6">
        <div className="flex items-start gap-3">
          <div className="grad flex h-12 w-12 shrink-0 items-center justify-center rounded-[13px] text-white">
            <ImageIcon size={24} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold leading-tight tracking-tight">Gallery</h2>
            <p className="text-xs tabular-nums text-muted">
              {props.version ? `Version ${props.version}` : "Version unknown"}
            </p>
          </div>
          <button
            onClick={props.onClose}
            data-tip="Close"
            aria-label="Close"
            className="icon-btn -mr-1 -mt-1"
          >
            <X size={17} />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-muted">
          A fast, local photo viewer with a filmstrip and a built-in annotation editor. Your
          photos are read straight from your folders — nothing is uploaded, imported, or
          catalogued anywhere.
        </p>

        <dl className="mt-5 divide-y divide-separator overflow-hidden rounded-xl bg-surface-2 text-sm">
          <div className="flex items-baseline justify-between gap-4 px-3.5 py-2.5">
            <dt className="text-muted">Made by</dt>
            <dd className="font-medium">Roji</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 px-3.5 py-2.5">
            <dt className="text-muted">Built with</dt>
            <dd className="font-medium">Tauri v2 · React · Konva</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 px-3.5 py-2.5">
            <dt className="text-muted">License</dt>
            <dd className="font-medium">MIT</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 px-3.5 py-2.5">
            <dt className="shrink-0 text-muted">Source</dt>
            {/* Plain text, not a link: there is no opener plugin, and a webview has nowhere
                to send a target=_blank on Android. */}
            <dd className="select-text truncate font-medium">github.com/Roj2/gallery</dd>
          </div>
        </dl>

        <button onClick={() => setLicenses(true)} className="btn btn-gray !bg-fill-strong mt-4 w-full">
          Open-source licenses
        </button>
        {props.onCheckUpdates && (
          <button
            disabled={checking}
            onClick={async () => {
              setChecking(true);
              await props.onCheckUpdates!();
              setChecking(false);
            }}
            className="btn btn-gray !bg-fill-strong mt-2 w-full"
          >
            {checking ? "Checking…" : "Check for updates"}
          </button>
        )}
      </div>
      {licenses && <Licenses onClose={() => setLicenses(false)} />}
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
      aria-label={props.title.replace(/ \(.*\)$/, "")}
      onClick={props.onClick}
      className="icon-btn"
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
