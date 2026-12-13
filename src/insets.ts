// Android only: MainActivity measures the system bars and keyboard and exposes them as
// "--inset-top:24px;--inset-bottom:0px;..." (index.css pads #root with them). It also pushes
// changes through window.__galleryInsets, but that can fire before this page exists, so the
// current values are read once on startup as well.
type InsetsBridge = { get(): string; setLightBars?(light: boolean): void };

function apply(css: string) {
  const style = document.documentElement.style;
  for (const decl of css.split(";")) {
    const [name, value] = decl.split(":");
    if (name?.startsWith("--inset-") && value) style.setProperty(name, value);
  }
}

export function installInsets() {
  const w = window as unknown as { GalleryInsets?: InsetsBridge; __galleryInsets?: (css: string) => void };
  w.__galleryInsets = apply;
  const current = w.GalleryInsets?.get();
  if (current) apply(current);
}

export function setLightSystemBars(light: boolean) {
  (window as unknown as { GalleryInsets?: InsetsBridge }).GalleryInsets?.setLightBars?.(light);
}
