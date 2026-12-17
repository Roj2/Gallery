import { useEffect, useState } from "react";
import { directUrl, viewableUrl, type ImageFile } from "../platform/api";

// Stands in for the width / height of a photo that failed to load.
export const BROKEN = -1;

// Called by App, not by the viewer, so going from a photo to the grid and back does not forget
// what has loaded and flash the skeleton again.
export function useSlides(files: ImageFile[], index: number, dir: string, visible: boolean) {
  // Photos that have finished loading, with their width / height.
  const [loadedSrcs, setLoadedSrcs] = useState<ReadonlyMap<string, number>>(() => new Map());
  const markLoaded = (src: string, ratio = 1) =>
    setLoadedSrcs((prev) => (prev.has(src) ? prev : new Map(prev).set(src, ratio)));
  const [converted, setConverted] = useState<Record<string, string>>({});
  useEffect(() => {
    setLoadedSrcs(new Map());
    setConverted({});
  }, [dir]);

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
  const toConvert = visible ? slides.filter((s) => !s.src).map((s) => s.key).join("\n") : "";

  useEffect(() => {
    for (const key of toConvert ? toConvert.split("\n") : [])
      viewableUrl(key.replace(/\?v=\d+$/, ""))
        .catch((err) => {
          console.warn("cannot convert", key, err);
          return "data:,";
        })
        .then((url) => setConverted((prev) => ({ ...prev, [key]: url })));
  }, [toConvert]);

  return { slides, loadedSrcs, markLoaded };
}
