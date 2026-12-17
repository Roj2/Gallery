import { useCallback, useEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArrowClockwise,
  FolderOpen,
  House,
  Image as ImageIcon,
} from "@phosphor-icons/react";
import {
  dirname,
  getCliFile,
  IMAGE_EXT_FILTER,
  listImages,
  listTrash,
  loadPrefs,
  openWithDialog,
  renameFile,
  restoreTrash,
  revealInExplorer,
  savePrefs,
  scanImageFolders,
  trashImage,
  viewableUrl,
  type ImageFile,
} from "./platform/api";
import StorageGate from "./platform/StorageGate";
import { requestBack, useBackHandler } from "./platform/back";
import { showError } from "./ui/dialogs";
import Editor from "./editor/Editor";
import { FolderView } from "./viewer/FolderView";
import { Home, useHome } from "./home/Home";
import { PhotoMenu, PhotoSheet, RenameDialog } from "./viewer/PhotoMenus";
import { usePlatform } from "./platform/platform";
import { sortFiles, type SortKey } from "./sort";
import { useTheme } from "./ui/theme";
import { findAndroidUpdate, findWindowsUpdate, useUpdater } from "./about/updater";
import { useSlides } from "./viewer/useSlides";
import { useZoom } from "./viewer/useZoom";
import { Viewer, type BrowseMode } from "./viewer/Viewer";

export default function App() {
  const { theme, cycle } = useTheme();
  const [view, setView] = useState<"home" | "viewer">("home");
  const [files, setFiles] = useState<ImageFile[]>([]);
  const [dir, setDir] = useState("");
  const [index, setIndex] = useState(0);
  const [recentDirs, setRecentDirs] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [savedMode, setSavedMode] = useState(() => localStorage.getItem("folderLayout"));
  const [showGrid, setShowGrid] = useState(false);
  // Opened from Home's Photos or Favourites tab, which is then where Back returns to.
  const [fromHomeTab, setFromHomeTab] = useState(false);
  const gridPlace = useRef({ dir: "", top: 0 });
  const [sort, setSort] = useState<SortKey>(
    () => (localStorage.getItem("sort") as SortKey) || "date-desc"
  );
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [appVersion, setAppVersion] = useState("");
  const zoom = useZoom();
  const { resetView } = zoom;
  const home = useHome(view === "home", recentDirs);
  const slides = useSlides(files, index, dir, view === "viewer");
  const { isAndroid, isWindows, storageGranted, refresh: refreshPlatform } = usePlatform();
  const mode: BrowseMode = savedMode ? (savedMode === "grid" ? "grid" : "strip") : isAndroid ? "grid" : "strip";
  const updater = useUpdater(isWindows ? findWindowsUpdate : isAndroid ? findAndroidUpdate : null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const sortRef = useRef(sort);
  const curPathRef = useRef("");
  const filesRef = useRef<ImageFile[]>([]);
  const indexRef = useRef(0);
  const current = files[index] as ImageFile | undefined;
  const isFav = current ? favorites.includes(current.path) : false;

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

  const go = useCallback(
    (delta: number) => {
      setIndex((i) => Math.min(files.length - 1, Math.max(0, i + delta)));
      resetView();
    },
    [files.length]
  );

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
    if (view !== "viewer" || editing || renaming !== null || zoom.zoomDraft !== null) return;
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
  }, [view, editing, renaming, zoom.zoomDraft, go, removeCurrent, openPicker, current, files.length, toggleFavorite, isAndroid, showGrid, mode, menu, switchMode, copyImageNotify, copyFilePath, copyFolderPath]);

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

  // Android's back gesture and the toolbar button share one ladder: shed whatever is layered
  // over the photo first, then the photo itself, then the tab. Returning false is what lets
  // Android close the app, so only Home on its starting tab may do that. The editor registers
  // its own handler, which runs ahead of this one while it is open.
  useBackHandler(() => {
    if (home.closeOverlay()) return true;
    if (zoom.zoomDraft !== null) {
      zoom.cancelZoomDraft();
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
    return home.leaveTab();
  });

  const openAction = isAndroid
    ? { Icon: ArrowClockwise, label: "Scan for photos", title: "Rescan for photos", onClick: rescanFolders }
    : { Icon: FolderOpen, label: "Open Image", title: "Open image (O)", onClick: openPicker };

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
    return (
      <Home
        home={home}
        updater={updater}
        touch={isAndroid}
        version={appVersion}
        theme={theme}
        onCycleTheme={cycle}
        sort={sort}
        onSort={setSort}
        recentDirs={recentDirs}
        favorites={favorites}
        openAction={openAction}
        onOpenDir={loadDir}
        onRemoveDir={removeRecent}
        onOpenPhoto={openFromHomeTab}
        toast={toastView}
      />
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

  const edit = () => setEditing(true);
  const rename = () => setRenaming(current.name);
  const favourite = () => toggleFavorite(current.path);
  const photoActions = {
    photo: current,
    onClose: () => setMenu(null),
    onEdit: edit,
    onRename: rename,
    onCopyPath: copyFilePath,
    onCopyFolder: copyFolderPath,
    onDelete: removeCurrent,
  };
  const overlays = (
    <>
      {menu && !isAndroid && (
        <PhotoMenu
          {...photoActions}
          at={menu}
          favourite={isFav}
          onFavourite={favourite}
          onCopyImage={copyImageNotify}
        />
      )}
      {menu && isAndroid && <PhotoSheet {...photoActions} />}
      {renaming !== null && (
        <RenameDialog
          name={renaming}
          touch={isAndroid}
          onChange={setRenaming}
          onCancel={() => setRenaming(null)}
          onRename={doRename}
        />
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

  const look = { theme, onCycleTheme: cycle, sort, onSort: setSort, onOpenPicker: openPicker };

  if (showGrid)
    return (
      <FolderView
        {...look}
        files={files}
        index={index}
        dir={dir}
        touch={isAndroid}
        keys={!editing && renaming === null && !menu}
        place={gridPlace}
        onFilmstrip={() => switchMode("strip")}
        onSelect={setIndex}
        onOpen={openFromGrid}
        onMenu={(i, x, y) => {
          setIndex(i);
          setMenu({ x, y });
        }}
      >
        {overlays}
      </FolderView>
    );

  return (
    <Viewer
      {...look}
      files={files}
      index={index}
      current={current}
      touch={isAndroid}
      mode={mode}
      backToGrid={backToGrid}
      favourite={isFav}
      zoom={zoom}
      slides={slides}
      onStep={go}
      onPick={(i) => {
        setIndex(i);
        resetView();
      }}
      onHome={() => setView("home")}
      onMode={switchMode}
      onMenu={(x, y) => setMenu({ x, y })}
      onFavourite={favourite}
      onEdit={edit}
      onRename={rename}
      onDelete={removeCurrent}
    >
      {overlays}
    </Viewer>
  );
}
