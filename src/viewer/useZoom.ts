import { useRef, useState } from "react";

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 10;

export function useZoom() {
  const [zoom, setZoom] = useState(1);
  const [zoomDraft, setZoomDraft] = useState<string | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const zoomAtOpenRef = useRef(1);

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

  const cancelZoomDraft = () => {
    setZoom(zoomAtOpenRef.current);
    setZoomDraft(null);
  };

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

  return {
    zoom, setZoom, pan, setPan, zoomDraft, setZoomDraft, dragRef, resetView,
    applyZoomPercent, commitZoomDraft, openZoomDraft, cancelZoomDraft,
    onWheel, onMouseDown, onMouseMove, endDrag,
  };
}
