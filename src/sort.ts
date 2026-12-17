import type { ImageFile } from "./platform/api";

export type SortKey =
  | "date-desc"
  | "date-asc"
  | "name-asc"
  | "name-desc"
  | "size-desc"
  | "size-asc";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function sortFiles(imgs: ImageFile[], sort: SortKey): ImageFile[] {
  const cmp = sort.startsWith("name")
    ? (a: ImageFile, b: ImageFile) => collator.compare(a.name, b.name)
    : sort.startsWith("size")
    ? (a: ImageFile, b: ImageFile) => a.size - b.size
    : (a: ImageFile, b: ImageFile) => a.modified_ms - b.modified_ms;
  const s = [...imgs].sort(cmp);
  return sort.endsWith("desc") ? s.reverse() : s;
}
