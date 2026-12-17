import { mockIPC } from "@tauri-apps/api/mocks";
import { version } from "../../package.json";

// Lets `npm run dev` render in a plain browser (e.g. a side preview pane) for UI work. Reads
// come from the dev server's /__preview endpoints; anything that would change files is
// refused, so a preview can never trash, rename or overwrite a real photo.
//   ?android        the touch layout
//   ?demo=<folder>  show only that folder instead of your real recents (README screenshots)
//   ?open=<file>    start in the viewer on that file
const query = new URLSearchParams(location.search);
const demo = query.get("demo");
const get = async (endpoint: string, params: Record<string, string> = {}) => {
  const r = await fetch(`/__preview/${endpoint}?${new URLSearchParams(params)}`);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
};

const readOnly = () => Promise.reject("Not available in the browser preview");

mockIPC(
  (cmd, args) => {
    const a = (args ?? {}) as Record<string, string>;
    switch (cmd) {
      case "load_prefs":
        return demo ? JSON.stringify({ recentDirs: [demo], favorites: [] }) : get("prefs");
      case "list_images":
        return get("list", { dir: a.dir });
      case "thumbnail":
        return a.path;
      case "platform_info":
        return {
          os: query.has("android") ? "android" : "windows",
          storage_granted: true,
        };
      case "scan_image_folders":
      case "list_trash":
        return [];
      case "get_cli_file":
        return query.get("open");
      case "plugin:updater|check":
      case "plugin:opener|open_url":
      case "save_prefs":
      case "plugin:dialog|open":
        return null;
      case "plugin:app|version":
        return version;
      case "trash_image":
      case "restore_trash":
      case "delete_trash_item":
      case "empty_trash":
      case "rename_file":
      case "save_image":
      case "reveal_in_explorer":
      case "open_with_dialog":
      case "plugin:dialog|save":
        return readOnly();
      default:
        console.warn("[browser preview] unmocked command", cmd, args);
        return null;
    }
  },
  { shouldMockEvents: true },
);

(window as unknown as { __TAURI_INTERNALS__: { convertFileSrc: (p: string) => string } })
  .__TAURI_INTERNALS__.convertFileSrc = (p) => `/__preview/file/${encodeURIComponent(p)}`;
