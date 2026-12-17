import { invoke, convertFileSrc } from "@tauri-apps/api/core";

export type ImageFile = { path: string; name: string; modified_ms: number; size: number };
export type TrashEntry = {
  id: string;
  original_path: string;
  name: string;
  deleted_ms: number;
  size: number;
  trashed_path: string;
};

export const listImages = (dir: string) => invoke<ImageFile[]>("list_images", { dir });
export type FolderEntry = { path: string; name: string; count: number };
export const scanImageFolders = () => invoke<FolderEntry[]>("scan_image_folders");
export const thumbnail = (path: string, size: number) =>
  invoke<string>("thumbnail", { path, size });
export const saveImage = (path: string, base64Data: string) =>
  invoke("save_image", { path, base64Data });
export const trashImage = (path: string) => invoke("trash_image", { path });
export const listTrash = () => invoke<TrashEntry[]>("list_trash");
export const restoreTrash = (id: string) => invoke<string>("restore_trash", { id });
export const deleteTrashItem = (id: string) => invoke("delete_trash_item", { id });
export const emptyTrash = () => invoke("empty_trash");
export const loadPrefs = () => invoke<string | null>("load_prefs");
export const savePrefs = (data: string) => invoke("save_prefs", { data });
export const saveWindow = () => invoke<void>("save_window");
export const getCliFile = () => invoke<string | null>("get_cli_file");
export const revealInExplorer = (path: string) => invoke("reveal_in_explorer", { path });
export const renameFile = (path: string, newName: string) =>
  invoke<string>("rename_file", { path, newName });
export const openWithDialog = (path: string) => invoke("open_with_dialog", { path });
export const fileUrl = convertFileSrc;
export const dirname = (p: string) => p.replace(/[/\\][^/\\]*$/, "");
export const basename = (p: string) => p.replace(/[/\\]+$/, "").split(/[/\\]/).pop() || p;

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

export const IMAGE_EXT_FILTER = [
  "png", "apng", "jpg", "jpeg", "jfif", "gif", "webp", "bmp", "avif", "svg", "ico", "tif", "tiff",
];

export const isVector = (path: string) => /\.svg$/i.test(path);

// No browser engine draws TIFF, so it is shown through a converted copy. The thumbnail command
// already makes one: asked for more pixels than the file has, it converts without resizing.
const needsConverting = (path: string) => /\.tiff?$/i.test(path);
export const viewableUrl = async (path: string) =>
  fileUrl(needsConverting(path) ? await thumbnail(path, 65535) : path);
export const directUrl = (path: string) => (needsConverting(path) ? null : fileUrl(path));
