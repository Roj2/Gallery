import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AppWindow,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Copy,
  ExternalLink,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Monitor,
  Moon,
  Pencil,
  PenLine,
  Sun,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  deleteImage,
  dirname,
  fileUrl,
  getCliFile,
  IMAGE_EXT_FILTER,
  listImages,
  openWithDialog,
  renameFile,
  revealInExplorer,
  type ImageFile,
} from "./api";
import Editor from "./Editor";

type Theme = "system" | "light" | "dark";
const THEME_ORDER: Theme[] = ["system", "light", "dark"];
const THEME_ICONS = { system: Monitor, light: Sun, dark: Moon };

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

export default function App() {
  const { theme, cycle } = useTheme();
  const [files, setFiles] = useState<ImageFile[]>([]);
  const [dir, setDir] = useState("");
  const [index, setIndex] = useState(0);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [thumbTip, setThumbTip] = useState<{ name: string; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [version, setVersion] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  const current = files[index] as ImageFile | undefined;

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const loadFile = useCallback(async (filePath: string) => {
    const dir = dirname(filePath);
    const imgs = await listImages(dir);
    const i = imgs.findIndex((f) => f.path === filePath);
    setFiles(imgs);
    setDir(dir);
    setIndex(i >= 0 ? i : 0);
    setEditing(false);
    resetView();
    localStorage.setItem("lastDir", dir);
  }, []);

  useEffect(() => {
    getCliFile().then(async (f) => {
      if (f) return loadFile(f);
      const lastDir = localStorage.getItem("lastDir");
      if (!lastDir) return;
      const imgs = await listImages(lastDir).catch(() => []);
      if (imgs.length) {
        setFiles(imgs);
        setDir(lastDir);
        setIndex(0);
      }
    });
    const unlisten = listen<string>("open-file", (e) => loadFile(e.payload));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [loadFile]);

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
    if (typeof f === "string") await loadFile(f);
  }, [loadFile]);

  const removeCurrent = useCallback(async () => {
    if (!current) return;
    if (!window.confirm(`Move "${current.name}" to the Recycle Bin?`)) return;
    await deleteImage(current.path);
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
    if (editing || renaming !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "Home") { setIndex(0); resetView(); }
      else if (e.key === "End") { setIndex(Math.max(0, files.length - 1)); resetView(); }
      else if (e.key === "Delete") removeCurrent();
      else if (e.key.toLowerCase() === "e" && current) setEditing(true);
      else if (e.key.toLowerCase() === "o") openPicker();
      else if (e.key === "F2" && current) setRenaming(current.name);
      else if (e.ctrlKey && e.key.toLowerCase() === "c" && current) copyImage();
      else if (e.key === "Escape") resetView();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, renaming, go, removeCurrent, openPicker, current, files.length, copyImage]);

  useEffect(() => {
    stripRef.current
      ?.querySelector(`[data-idx="${index}"]`)
      ?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [index, files]);

  // ponytail: 2s dir poll; swap for a notify-based file watcher if folders get huge
  useEffect(() => {
    if (!dir || editing) return;
    const t = setInterval(async () => {
      const imgs = await listImages(dir).catch(() => null);
      if (!imgs) return;
      setFiles((prev) => {
        if (prev.length === imgs.length && prev.every((p, i) => p.path === imgs[i].path))
          return prev;
        const curPath = prev[index]?.path;
        const ni = imgs.findIndex((f) => f.path === curPath);
        setIndex(ni >= 0 ? ni : Math.min(index, Math.max(0, imgs.length - 1)));
        return imgs;
      });
    }, 2000);
    return () => clearInterval(t);
  }, [dir, index, editing]);

  const onWheel = (e: React.WheelEvent) => {
    const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    setZoom((z) => {
      const nz = Math.min(10, Math.max(1, z * factor));
      if (nz === 1) setPan({ x: 0, y: 0 });
      return nz;
    });
  };

  const onMouseDown = (e: React.MouseEvent) => {
    if (zoom === 1) return;
    dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };
  const onMouseMove = (e: React.MouseEvent) => {
    const d = dragRef.current;
    if (!d) return;
    setPan({ x: d.px + (e.clientX - d.x), y: d.py + (e.clientY - d.y) });
  };
  const endDrag = () => (dragRef.current = null);

  const src = current ? `${fileUrl(current.path)}?v=${version}` : "";
  const ThemeIcon = THEME_ICONS[theme];

  if (!current) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <ImageIcon size={64} className="text-neutral-300 dark:text-neutral-600" />
        <p className="text-neutral-500 dark:text-neutral-400">No image open</p>
        <button
          onClick={openPicker}
          className="grad flex items-center gap-2 rounded-lg px-4 py-2 font-medium text-white hover:brightness-110"
        >
          <FolderOpen size={18} /> Open Image
        </button>
        <p className="text-xs text-neutral-500">
          Tip: set Gallery as your default photo app to open images by double-clicking them.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-neutral-200 bg-white/80 px-3 py-1.5 text-sm backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-900/80">
        <span className="truncate font-medium">{current.name}</span>
        <span className="ml-2 shrink-0 text-neutral-500">
          {index + 1} / {files.length}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <TopButton title="Zoom out" onClick={() => setZoom((z) => Math.max(1, z / 1.2))}>
            <ZoomOut size={17} />
          </TopButton>
          <span className="w-12 text-center text-xs text-neutral-400">
            {Math.round(zoom * 100)}%
          </span>
          <TopButton title="Zoom in" onClick={() => setZoom((z) => Math.min(10, z * 1.2))}>
            <ZoomIn size={17} />
          </TopButton>
          <div className="mx-1 h-5 w-px bg-neutral-300 dark:bg-neutral-700" />
          <TopButton title={`Theme: ${theme}`} onClick={cycle}>
            <ThemeIcon size={17} />
          </TopButton>
          <TopButton title="Open (O)" onClick={openPicker}>
            <FolderOpen size={17} />
          </TopButton>
          <TopButton title="Edit (E)" onClick={() => setEditing(true)}>
            <Pencil size={17} />
          </TopButton>
          <TopButton title="Delete (Del)" onClick={removeCurrent}>
            <Trash2 size={17} />
          </TopButton>
        </div>
      </div>

      <div
        className="relative flex-1 overflow-hidden"
        onWheel={onWheel}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={endDrag}
        onMouseLeave={endDrag}
        onDoubleClick={() => (zoom === 1 ? setZoom(2.5) : resetView())}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu({ x: e.clientX, y: e.clientY });
        }}
        style={{ cursor: zoom > 1 ? (dragRef.current ? "grabbing" : "grab") : "default" }}
      >
        <img
          src={src}
          alt={current.name}
          draggable={false}
          className="absolute inset-0 m-auto max-h-full max-w-full object-contain"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transition: dragRef.current ? "none" : "transform 120ms ease-out",
          }}
        />
        {index > 0 && (
          <NavChevron side="left" onClick={() => go(-1)}>
            <ChevronLeft size={28} />
          </NavChevron>
        )}
        {index < files.length - 1 && (
          <NavChevron side="right" onClick={() => go(1)}>
            <ChevronRight size={28} />
          </NavChevron>
        )}
      </div>

      <div
        ref={stripRef}
        className="filmstrip flex shrink-0 gap-1.5 overflow-x-auto border-t border-neutral-200 bg-white/80 px-2 py-2 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-900/80"
      >
        {files.map((f, i) => (
          <button
            key={f.path}
            data-idx={i}
            onClick={() => {
              setIndex(i);
              resetView();
            }}
            className={`h-16 w-16 shrink-0 overflow-hidden rounded-md p-[2px] transition-opacity ${
              i === index ? "grad" : "opacity-60 hover:opacity-100"
            }`}
            onMouseEnter={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setThumbTip({ name: f.name, x: r.left + r.width / 2, y: r.top - 8 });
            }}
            onMouseLeave={() => setThumbTip(null)}
          >
            <img
              src={i === index ? src : fileUrl(f.path)}
              alt={f.name}
              loading="lazy"
              decoding="async"
              draggable={false}
              className="h-full w-full rounded object-cover"
            />
          </button>
        ))}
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
              top: Math.min(menu.y, window.innerHeight - 300),
            }}
          >
            <MenuItem icon={<Pencil size={14} />} onClick={() => setEditing(true)}>
              Edit
            </MenuItem>
            <MenuItem icon={<Copy size={14} />} onClick={copyImage}>
              Copy image
            </MenuItem>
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
            <MenuItem icon={<ExternalLink size={14} />} onClick={() => revealInExplorer(current.path)}>
              Show in Explorer
            </MenuItem>
            <MenuItem icon={<AppWindow size={14} />} onClick={() => openWithDialog(current.path)}>
              Open with…
            </MenuItem>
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
      className={`absolute top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white/80 backdrop-blur transition-all hover:scale-110 hover:bg-black/70 hover:text-white active:scale-95 ${
        props.side === "left" ? "left-3" : "right-3"
      }`}
    >
      {props.children}
    </button>
  );
}
