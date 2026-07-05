import { invoke, convertFileSrc } from "@tauri-apps/api/core";

export type ImageFile = { path: string; name: string; modified_ms: number };

export const listImages = (dir: string) => invoke<ImageFile[]>("list_images", { dir });
export const saveImage = (path: string, base64Data: string) =>
  invoke("save_image", { path, base64Data });
export const deleteImage = (path: string) => invoke("delete_image", { path });
export const getCliFile = () => invoke<string | null>("get_cli_file");
export const revealInExplorer = (path: string) => invoke("reveal_in_explorer", { path });
export const renameFile = (path: string, newName: string) =>
  invoke<string>("rename_file", { path, newName });
export const openWithDialog = (path: string) => invoke("open_with_dialog", { path });
export const fileUrl = convertFileSrc;
export const dirname = (p: string) => p.replace(/[/\\][^/\\]*$/, "");

export const IMAGE_EXT_FILTER = [
  "png", "jpg", "jpeg", "jfif", "gif", "webp", "bmp", "avif", "svg", "ico",
];
