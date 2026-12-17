import { useCallback, useEffect, useRef, useState } from "react";
import {
  Stage,
  Layer,
  Group,
  Image as KImage,
  Line,
  Arrow,
  Rect,
  Ellipse,
  Text,
  Transformer,
} from "react-konva";
import type Konva from "konva";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  ArrowArcLeft,
  ArrowArcRight,
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowUpRight,
  Check,
  Circle,
  Clock,
  Crop,
  Cursor,
  FlipHorizontal,
  FlipVertical,
  FloppyDisk,
  FloppyDiskBack,
  PencilSimple,
  Square,
  TextT,
  X,
} from "@phosphor-icons/react";
import { dirname, saveImage, viewableUrl, type ImageFile } from "../platform/api";
import { useBackHandler } from "../platform/back";
import { askConfirm, showError } from "../ui/dialogs";
import { COLORS, type Shape, type Tool } from "./editorShared";
import { MobileEditor } from "./MobileEditor";

type Box = { x: number; y: number; w: number; h: number };

const FONT_CANDIDATES = [
  "Bahnschrift", "Segoe UI", "Arial", "Georgia", "Cambria", "Candara",
  "Corbel", "Impact", "Verdana", "Tahoma", "Trebuchet MS", "Times New Roman",
  "Palatino Linotype", "Garamond", "Courier New", "Consolas", "Comic Sans MS",
  "Segoe Script", "Segoe Print", "Ink Free", "Gabriola", "MV Boli",
];

function detectFonts(): string[] {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const sample = "mmMMWWlli10@#";
  const measure = (font: string) => {
    ctx.font = `72px ${font}`;
    return ctx.measureText(sample).width;
  };
  const mono = measure("monospace");
  const sans = measure("sans-serif");
  return FONT_CANDIDATES.filter(
    (f) => measure(`"${f}", monospace`) !== mono || measure(`"${f}", sans-serif`) !== sans
  );
}

// The CSS splits desktop and touch on the same query, so the editor follows it rather than
// the platform: a touch laptop gets the phone layout and the browser preview can emulate it.
function useCoarsePointer() {
  const [coarse, setCoarse] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const on = () => setCoarse(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return coarse;
}

function storedNumber(key: string, min: number, max: number, fallback: number) {
  const n = Number(localStorage.getItem(key));
  return n ? Math.max(min, Math.min(max, n)) : fallback;
}

let nextId = 1;
const uid = () => `s${nextId++}`;

export default function Editor(props: {
  file: ImageFile;
  onClose: () => void;
  onSaved: (path: string) => void;
}) {
  const { file, onClose, onSaved } = props;
  const touch = useCoarsePointer();
  const [base, setBase] = useState<HTMLCanvasElement | null>(null);
  const [baked, setBaked] = useState(false);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [tool, setTool] = useState<Tool>(() => (touch ? "pen" : "select"));
  const [color, setColor] = useState(() => localStorage.getItem("edit.color") || COLORS[0]);
  // Not the older edit.width / edit.fontSize: versions up to 1.0.8 saved 1 and 8 there on first
  // run by mistake, and those would stick.
  const [width, setWidth] = useState(() => storedNumber("edit.lineWidth", 1, 12, 4));
  const [fonts] = useState(detectFonts);
  const [font, setFont] = useState(() => {
    const saved = localStorage.getItem("edit.font");
    if (saved && fonts.includes(saved)) return saved;
    return fonts.includes("Bahnschrift") ? "Bahnschrift" : fonts[0] ?? "sans-serif";
  });
  const [fontSize, setFontSize] = useState(() => storedNumber("edit.textSize", 8, 200, 28));

  useEffect(() => {
    localStorage.setItem("edit.color", color);
    localStorage.setItem("edit.lineWidth", String(width));
    localStorage.setItem("edit.font", font);
    localStorage.setItem("edit.textSize", String(fontSize));
  }, [color, width, font, fontSize]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cropRect, setCropRect] = useState<Box | null>(null);
  const [textInput, setTextInput] = useState<{ x: number; y: number; value: string } | null>(null);
  const [container, setContainer] = useState({ w: 0, h: 0 });
  const [saving, setSaving] = useState(false);

  const stageRef = useRef<Konva.Stage>(null);
  const layerRef = useRef<Konva.Layer>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const drawingRef = useRef(false);
  const historyRef = useRef<{ stack: Shape[][]; redo: Shape[][]; lastKey?: string; lastTime: number }>(
    { stack: [], redo: [], lastTime: 0 }
  );

  const dirty = shapes.length > 0 || baked;

  const commit = (next: Shape[], coalesceKey?: string) => {
    const h = historyRef.current;
    const now = Date.now();
    if (!(coalesceKey && coalesceKey === h.lastKey && now - h.lastTime < 800)) {
      h.stack.push(shapes);
      if (h.stack.length > 100) h.stack.shift();
    }
    h.lastKey = coalesceKey;
    h.lastTime = now;
    h.redo = [];
    setShapes(next);
  };

  const undo = () => {
    const h = historyRef.current;
    const prev = h.stack.pop();
    if (!prev) return;
    h.redo.push(shapes);
    h.lastKey = undefined;
    setShapes(prev);
    setSelectedId(null);
  };

  const redo = () => {
    const h = historyRef.current;
    const next = h.redo.pop();
    if (!next) return;
    h.stack.push(shapes);
    h.lastKey = undefined;
    setShapes(next);
    setSelectedId(null);
  };

  useEffect(() => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext("2d")!.drawImage(img, 0, 0);
      setBase(c);
    };
    const fail = () => {
      showError("This photo can't be edited", "The file may be damaged.");
      onClose();
    };
    img.onerror = fail;
    viewableUrl(file.path).then((url) => (img.src = url), fail);
  }, [file.path]);

  useEffect(() => {
    const measure = () => {
      const el = wrapRef.current;
      if (el) setContainer({ w: el.clientWidth, h: el.clientHeight });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [base]);

  const scale = base
    ? Math.min(
        (container.w - 32) / base.width,
        (container.h - 32) / base.height,
        1
      )
    : 1;
  const stageW = base ? Math.max(1, base.width * scale) : 1;
  const stageH = base ? Math.max(1, base.height * scale) : 1;

  useEffect(() => {
    const tr = trRef.current;
    const layer = layerRef.current;
    if (!tr || !layer) return;
    const node = selectedId ? layer.findOne(`#${selectedId}`) : null;
    tr.nodes(node ? [node] : []);
  }, [selectedId, shapes]);

  useEffect(() => {
    const s = shapes.find((x) => x.id === selectedId);
    if (!s) return;
    setColor(s.color);
    if (s.type === "text") {
      setFont(s.font);
      setFontSize(Math.max(8, Math.round(s.size * scale)));
    } else {
      setWidth(Math.max(1, Math.min(12, Math.round(s.width * scale))));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const pointer = () => {
    const p = stageRef.current?.getPointerPosition();
    return p ? { x: p.x / scale, y: p.y / scale } : { x: 0, y: 0 };
  };

  const clearShapesOk = async () => {
    if (shapes.length === 0) return true;
    const ok = await askConfirm({
      title: "Remove your drawings?",
      body: "Rotating, flipping or cropping the photo removes what you have added to it so far.",
      action: "Continue",
      danger: true,
    });
    if (!ok) return false;
    historyRef.current = { stack: [], redo: [], lastTime: 0 };
    setShapes([]);
    setSelectedId(null);
    return true;
  };

  const onDown = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (textInput) return;
    const { x, y } = pointer();
    if (tool === "select") {
      if (e.target === stageRef.current || e.target.name() === "base") setSelectedId(null);
      return;
    }
    if (tool === "text") {
      e.evt.preventDefault();
      setTextInput({ x, y, value: "" });
      return;
    }
    drawingRef.current = true;
    if (tool === "pen") setDraft({ id: uid(), type: "pen", points: [x, y], color, width: width / scale });
    else if (tool === "arrow") setDraft({ id: uid(), type: "arrow", points: [x, y, x, y], color, width: width / scale });
    else if (tool === "rect" || tool === "ellipse")
      setDraft({ id: uid(), type: tool, x, y, w: 0, h: 0, color, width: width / scale });
    else if (tool === "crop") setCropRect({ x, y, w: 0, h: 0 });
  };

  const onMove = () => {
    if (!drawingRef.current) return;
    const { x, y } = pointer();
    if (tool === "crop") {
      setCropRect((r) => (r ? { ...r, w: x - r.x, h: y - r.y } : r));
      return;
    }
    setDraft((d) => {
      if (!d) return d;
      if (d.type === "pen") return { ...d, points: [...d.points, x, y] };
      if (d.type === "arrow") return { ...d, points: [d.points[0], d.points[1], x, y] };
      if (d.type === "rect" || d.type === "ellipse") return { ...d, w: x - d.x, h: y - d.y };
      return d;
    });
  };

  const onUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (tool === "crop") {
      setCropRect((r) => (r && Math.abs(r.w) > 4 && Math.abs(r.h) > 4 ? r : null));
      return;
    }
    if (draft) {
      const tooSmall =
        (draft.type === "arrow" &&
          Math.hypot(draft.points[2] - draft.points[0], draft.points[3] - draft.points[1]) < 4) ||
        ((draft.type === "rect" || draft.type === "ellipse") &&
          Math.abs(draft.w) < 4 && Math.abs(draft.h) < 4);
      if (!tooSmall) commit([...shapes, draft]);
    }
    setDraft(null);
  };

  const commitText = () => {
    if (textInput && textInput.value.trim()) {
      const t = textInput;
      commit([
        ...shapes,
        { id: uid(), type: "text", x: t.x, y: t.y, text: t.value, color, size: fontSize / scale, font },
      ]);
    }
    setTextInput(null);
  };

  const editText = (t: Extract<Shape, { type: "text" }>) => {
    setSelectedId(null);
    commit(shapes.filter((x) => x.id !== t.id));
    setColor(t.color);
    setFont(t.font);
    setFontSize(Math.max(8, Math.round(t.size * scale)));
    setTextInput({ x: t.x, y: t.y, value: t.text });
  };

  const selected = shapes.find((s) => s.id === selectedId);

  const applyColor = (c: string) => {
    setColor(c);
    if (selected) updateShape(selected.id, { color: c }, `c-${selected.id}`);
  };
  const applyWidth = (w: number) => {
    setWidth(w);
    if (selected && selected.type !== "text")
      updateShape(selected.id, { width: w / scale }, `w-${selected.id}`);
  };
  const applyFont = (f: string) => {
    setFont(f);
    if (selected?.type === "text") updateShape(selected.id, { font: f }, `f-${selected.id}`);
  };
  const applyFontSize = (n: number) => {
    setFontSize(n);
    if (selected?.type === "text") updateShape(selected.id, { size: n / scale }, `s-${selected.id}`);
  };

  const addTimestamp = () => {
    if (!base) return;
    const d = new Date(file.modified_ms || Date.now());
    const text = `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    const size = Math.max(16, Math.round(base.width * 0.028));
    const id = uid();
    commit([
      ...shapes,
      {
        id,
        type: "text",
        x: Math.max(8, base.width - text.length * size * 0.55 - 24),
        y: base.height - size - 24,
        text,
        color: "#ffb020",
        size,
        font: fonts.includes("Bahnschrift") ? "Bahnschrift" : font,
      },
    ]);
    setTool("select");
    setSelectedId(id);
  };

  const bake = async (fn: (src: HTMLCanvasElement) => HTMLCanvasElement) => {
    if (!base || !(await clearShapesOk())) return false;
    setBase(fn(base));
    setBaked(true);
    setCropRect(null);
    return true;
  };

  const rotate = (dir: 1 | -1) =>
    bake((src) => {
      const c = document.createElement("canvas");
      c.width = src.height;
      c.height = src.width;
      const ctx = c.getContext("2d")!;
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((dir * Math.PI) / 2);
      ctx.drawImage(src, -src.width / 2, -src.height / 2);
      return c;
    });

  const flip = (horizontal: boolean) =>
    bake((src) => {
      const c = document.createElement("canvas");
      c.width = src.width;
      c.height = src.height;
      const ctx = c.getContext("2d")!;
      ctx.translate(horizontal ? c.width : 0, horizontal ? 0 : c.height);
      ctx.scale(horizontal ? -1 : 1, horizontal ? 1 : -1);
      ctx.drawImage(src, 0, 0);
      return c;
    });

  const applyCrop = async () => {
    if (!base || !cropRect) return;
    const x = Math.max(0, Math.round(Math.min(cropRect.x, cropRect.x + cropRect.w)));
    const y = Math.max(0, Math.round(Math.min(cropRect.y, cropRect.y + cropRect.h)));
    const w = Math.min(base.width - x, Math.round(Math.abs(cropRect.w)));
    const h = Math.min(base.height - y, Math.round(Math.abs(cropRect.h)));
    if (w < 2 || h < 2) return;
    const done = await bake((src) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d")!.drawImage(src, x, y, w, h, 0, 0, w, h);
      return c;
    });
    if (done) setTool("select");
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    commit(shapes.filter((sh) => sh.id !== selectedId));
    setSelectedId(null);
  };

  const updateShape = (id: string, patch: Partial<Shape>, coalesceKey?: string) =>
    commit(
      shapes.map((sh) => (sh.id === id ? ({ ...sh, ...patch } as Shape) : sh)),
      coalesceKey
    );

  const doSave = useCallback(
    async (saveAs: boolean) => {
      if (!base || saving) return;
      setSaving(true);
      try {
        setSelectedId(null);
        setCropRect(null);
        commitText();
        await new Promise((r) => setTimeout(r, 60));
        const ext = (file.path.split(".").pop() || "").toLowerCase();
        const overwritable = ["png", "jpg", "jpeg", "jfif"].includes(ext);
        let target = file.path;
        if (saveAs || !overwritable) {
          const suggested = overwritable
            ? file.name.replace(/(\.[^.]+)$/, "-edited$1")
            : file.name.replace(/\.[^.]+$/, "") + "-edited.png";
          const picked = await saveDialog({
            defaultPath: `${dirname(file.path)}/${suggested}`,
            filters: [
              { name: "PNG image", extensions: ["png"] },
              { name: "JPEG image", extensions: ["jpg", "jpeg"] },
            ],
          });
          if (!picked) return;
          target = picked;
        }
        const jpeg = /\.(jpe?g|jfif)$/i.test(target);
        const dataUrl = stageRef.current!.toDataURL({
          pixelRatio: 1 / scale,
          mimeType: jpeg ? "image/jpeg" : "image/png",
          quality: 0.92,
        });
        await saveImage(target, dataUrl.split(",")[1]);
        onSaved(target);
      } finally {
        setSaving(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, saving, file, scale, onSaved]
  );

  const close = useCallback(async () => {
    if (
      !dirty ||
      (await askConfirm({ title: "Discard your edits?", action: "Discard", danger: true }))
    )
      onClose();
  }, [dirty, onClose]);

  // Escape and Android's back gesture unwind the same ladder, innermost first, so neither
  // throws away an in-progress crop or a whole editing session in one press.
  const stepBack = useCallback(() => {
    if (textInput) setTextInput(null);
    else if (cropRect) setCropRect(null);
    else if (selectedId) setSelectedId(null);
    else close();
  }, [textInput, cropRect, selectedId, close]);

  useBackHandler(() => {
    stepBack();
    return true;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        stepBack();
      } else if (e.ctrlKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.ctrlKey && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (e.ctrlKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        doSave(false);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedId && !textInput) {
        deleteSelected();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textInput, selectedId, stepBack, doSave, shapes]);

  const selectable = tool === "select";
  const renderShape = (s: Shape, isDraft = false) => {
    const common = {
      id: s.id,
      draggable: selectable && !isDraft,
      onClick: () => selectable && setSelectedId(s.id),
      onTap: () => selectable && setSelectedId(s.id),
    };
    if (s.type === "pen" || s.type === "arrow") {
      const Comp = s.type === "pen" ? Line : Arrow;
      return (
        <Comp
          key={s.id}
          {...common}
          points={s.points}
          stroke={s.color}
          fill={s.color}
          strokeWidth={s.width}
          lineCap="round"
          lineJoin="round"
          tension={s.type === "pen" ? 0.4 : 0}
          pointerLength={s.type === "arrow" ? s.width * 4 : undefined}
          pointerWidth={s.type === "arrow" ? s.width * 4 : undefined}
          hitStrokeWidth={Math.max(s.width, 12 / scale)}
          onDragEnd={(e) => {
            const n = e.target;
            updateShape(s.id, {
              points: s.points.map((v, i) => v + (i % 2 === 0 ? n.x() : n.y())),
            });
            n.position({ x: 0, y: 0 });
          }}
        />
      );
    }
    if (s.type === "rect" || s.type === "ellipse") {
      const x = Math.min(s.x, s.x + s.w);
      const y = Math.min(s.y, s.y + s.h);
      const w = Math.abs(s.w);
      const h = Math.abs(s.h);
      const shared = {
        ...common,
        stroke: s.color,
        strokeWidth: s.width,
        onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) =>
          updateShape(s.id, { x: e.target.x() + (s.type === "ellipse" ? -w / 2 : 0), y: e.target.y() + (s.type === "ellipse" ? -h / 2 : 0), w, h }),
        onTransformEnd: (e: Konva.KonvaEventObject<Event>) => {
          const n = e.target;
          const nw = Math.max(2, w * n.scaleX());
          const nh = Math.max(2, h * n.scaleY());
          n.scale({ x: 1, y: 1 });
          updateShape(s.id, {
            x: n.x() + (s.type === "ellipse" ? -nw / 2 : 0),
            y: n.y() + (s.type === "ellipse" ? -nh / 2 : 0),
            w: nw,
            h: nh,
          });
        },
      };
      return s.type === "rect" ? (
        <Rect key={s.id} {...shared} x={x} y={y} width={w} height={h} cornerRadius={2} />
      ) : (
        <Ellipse key={s.id} {...shared} x={x + w / 2} y={y + h / 2} radiusX={w / 2} radiusY={h / 2} />
      );
    }
    if (s.type === "text") {
      const t = s;
      return (
        <Text
          key={t.id}
          {...common}
          x={t.x}
          y={t.y}
          text={t.text}
          fill={t.color}
          fontSize={t.size}
          fontFamily={t.font}
          fontStyle="bold"
          shadowColor="rgba(0,0,0,0.6)"
          shadowBlur={t.size / 8}
          onDblClick={() => selectable && editText(t)}
          onDblTap={() => selectable && editText(t)}
          onDragEnd={(e) => updateShape(t.id, { x: e.target.x(), y: e.target.y() })}
          onTransformEnd={(e) => {
            const n = e.target as Konva.Text;
            updateShape(t.id, {
              x: n.x(),
              y: n.y(),
              size: Math.max(6, t.size * n.scaleY()),
            });
            n.scale({ x: 1, y: 1 });
          }}
        />
      );
    }
    return null;
  };

  const canvas = (
    <div ref={wrapRef} className="relative flex flex-1 items-center justify-center overflow-hidden">
      {base && container.w > 0 && (
        <div className="relative" style={{ width: stageW, height: stageH }}>
          <Stage
            ref={stageRef}
            width={stageW}
            height={stageH}
            onMouseDown={onDown}
            onMouseMove={onMove}
            onMouseUp={onUp}
            onTouchStart={onDown}
            onTouchMove={onMove}
            onTouchEnd={onUp}
            style={{ cursor: tool === "select" ? "default" : "crosshair" }}
          >
            <Layer ref={layerRef}>
              <Group scaleX={scale} scaleY={scale}>
                <KImage name="base" image={base} />
                {shapes.map((s) => renderShape(s))}
                {draft && renderShape(draft, true)}
                {cropRect && (
                  <Rect
                    x={Math.min(cropRect.x, cropRect.x + cropRect.w)}
                    y={Math.min(cropRect.y, cropRect.y + cropRect.h)}
                    width={Math.abs(cropRect.w)}
                    height={Math.abs(cropRect.h)}
                    stroke="#d946ef"
                    strokeWidth={2 / scale}
                    dash={[8 / scale, 6 / scale]}
                    fill="rgba(217,70,239,0.08)"
                    listening={false}
                  />
                )}
              </Group>
              <Transformer
                ref={trRef}
                rotateEnabled={false}
                flipEnabled={false}
                anchorStroke="#d946ef"
                anchorSize={touch ? 16 : 10}
                anchorCornerRadius={touch ? 8 : 2}
                // Finger-sized handles on all eight points bury a line of small text.
                padding={touch ? 8 : 0}
                enabledAnchors={
                  touch ? ["top-left", "top-right", "bottom-left", "bottom-right"] : undefined
                }
                borderStroke="#d946ef"
              />
            </Layer>
          </Stage>
          {textInput && (
            <input
              autoFocus
              value={textInput.value}
              onChange={(e) => setTextInput({ ...textInput, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitText();
                else if (e.key === "Escape") setTextInput(null);
                e.stopPropagation();
              }}
              onBlur={commitText}
              placeholder="Text"
              spellCheck={false}
              className="absolute m-0 border-0 bg-transparent p-0 font-bold outline-none placeholder:text-black/30 dark:placeholder:text-white/30"
              style={{
                left: textInput.x * scale,
                top: textInput.y * scale,
                color,
                caretColor: color,
                fontSize,
                fontFamily: font,
                lineHeight: 1,
                textShadow: "0 1px 4px rgba(0,0,0,0.6)",
                width: `${Math.max(textInput.value.length + 2, 5)}ch`,
              }}
            />
          )}
        </div>
      )}
      {!base && <p className="text-muted">Loading…</p>}
    </div>
  );

  if (touch)
    return (
      <MobileEditor
        tool={tool}
        setTool={(t) => {
          setTool(t);
          setSelectedId(null);
          setCropRect(null);
        }}
        selected={selected}
        color={color}
        onColor={applyColor}
        width={width}
        onWidth={applyWidth}
        fonts={fonts}
        font={font}
        onFont={applyFont}
        fontSize={fontSize}
        onFontSize={applyFontSize}
        cropReady={!!cropRect}
        onApplyCrop={applyCrop}
        onRotate={rotate}
        onFlip={flip}
        onTimestamp={addTimestamp}
        onDelete={deleteSelected}
        canUndo={historyRef.current.stack.length > 0}
        canRedo={historyRef.current.redo.length > 0}
        onUndo={undo}
        onRedo={redo}
        canSave={dirty || !!textInput?.value.trim()}
        saving={saving}
        onSave={() => doSave(false)}
        onCancel={close}
      >
        {canvas}
      </MobileEditor>
    );

  return (
    <div className="app-insets fixed inset-0 z-50 flex flex-col bg-bg">
      <div className="bar flex shrink-0 flex-wrap items-center gap-1 border-b px-2 py-1.5">
        <ToolBtn active={tool === "select"} title="Select / move" onClick={() => setTool("select")}>
          <Cursor size={17} />
        </ToolBtn>
        <ToolBtn active={tool === "pen"} title="Draw" onClick={() => setTool("pen")}>
          <PencilSimple size={17} />
        </ToolBtn>
        <ToolBtn active={tool === "arrow"} title="Arrow" onClick={() => setTool("arrow")}>
          <ArrowUpRight size={17} />
        </ToolBtn>
        <ToolBtn active={tool === "rect"} title="Rectangle" onClick={() => setTool("rect")}>
          <Square size={17} />
        </ToolBtn>
        <ToolBtn active={tool === "ellipse"} title="Ellipse" onClick={() => setTool("ellipse")}>
          <Circle size={17} />
        </ToolBtn>
        <ToolBtn active={tool === "text"} title="Text (click image to place)" onClick={() => setTool("text")}>
          <TextT size={17} />
        </ToolBtn>
        <ToolBtn active={false} title="Add timestamp" onClick={addTimestamp}>
          <Clock size={17} />
        </ToolBtn>

        <div className="mx-1 h-5 w-px bg-separator" />

        {COLORS.map((c) => (
          <button
            key={c}
            aria-label={`Colour ${c}`}
            aria-pressed={color === c}
            onClick={() => applyColor(c)}
            className={`h-5 w-5 rounded-full border-2 transition-transform hover:scale-110 active:scale-95 ${color === c ? "scale-110 border-ink" : "border-separator"}`}
            style={{ background: c }}
          />
        ))}
        <label
          data-tip="Custom color"
          className="relative h-5 w-5 cursor-pointer rounded-full border-2 border-separator transition-transform hover:scale-110"
          style={{ background: "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }}
        >
          <input
            type="color"
            aria-label="Custom colour"
            value={color}
            onChange={(e) => applyColor(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <input
          type="range"
          min={1}
          max={12}
          value={width}
          onChange={(e) => applyWidth(Number(e.target.value))}
          title="Stroke width"
          className="slider mx-1 w-24"
          style={{ "--p": `${((width - 1) / 11) * 100}%` } as React.CSSProperties}
        />

        <div className="mx-1 h-5 w-px bg-separator" />

        <select
          value={font}
          onChange={(e) => applyFont(e.target.value)}
          data-tip="Font"
          className="select field h-7 w-32 rounded-lg px-2 text-xs"
          style={{ fontFamily: font }}
        >
          {fonts.map((f) => (
            <option key={f} value={f} style={{ fontFamily: f }}>
              {f}
            </option>
          ))}
        </select>
        <SizeInput value={fontSize} onCommit={applyFontSize} />

        <div className="mx-1 h-5 w-px bg-separator" />

        <ToolBtn active={false} title="Rotate left" onClick={() => rotate(-1)}>
          <ArrowCounterClockwise size={17} />
        </ToolBtn>
        <ToolBtn active={false} title="Rotate right" onClick={() => rotate(1)}>
          <ArrowClockwise size={17} />
        </ToolBtn>
        <ToolBtn active={false} title="Flip horizontal" onClick={() => flip(true)}>
          <FlipHorizontal size={17} />
        </ToolBtn>
        <ToolBtn active={false} title="Flip vertical" onClick={() => flip(false)}>
          <FlipVertical size={17} />
        </ToolBtn>
        <ToolBtn active={tool === "crop"} title="Crop (drag a region)" onClick={() => setTool("crop")}>
          <Crop size={17} />
        </ToolBtn>
        {cropRect && (
          <button
            onClick={applyCrop}
            className="btn btn-accent h-7 gap-1 rounded-lg px-2.5 text-xs"
          >
            <Check size={14} /> Apply crop
          </button>
        )}

        <div className="mx-1 h-5 w-px bg-separator" />

        <ToolBtn active={false} title="Undo (Ctrl+Z)" onClick={undo}>
          <ArrowArcLeft size={17} />
        </ToolBtn>
        <ToolBtn active={false} title="Redo (Ctrl+Y)" onClick={redo}>
          <ArrowArcRight size={17} />
        </ToolBtn>

        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={() => doSave(false)}
            disabled={saving}
            className="btn btn-accent h-8 gap-1.5 px-3"
          >
            <FloppyDisk size={15} /> Save
          </button>
          <button
            onClick={() => doSave(true)}
            disabled={saving}
            className="btn btn-gray h-8 gap-1.5 px-3"
            title="Save as…"
          >
            <FloppyDiskBack size={15} /> Save As
          </button>
          <ToolBtn active={false} title="Close (Esc)" onClick={close}>
            <X size={17} />
          </ToolBtn>
        </div>
      </div>

      {canvas}
    </div>
  );
}

function SizeInput(props: { value: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState(String(props.value));
  useEffect(() => setText(String(props.value)), [props.value]);
  const commit = () => {
    const n = Math.max(8, Math.min(200, Number(text) || props.value));
    setText(String(n));
    if (n !== props.value) props.onCommit(n);
  };
  return (
    <input
      type="number"
      min={8}
      max={200}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (n >= 8 && n <= 200) props.onCommit(n);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          commit();
          (e.target as HTMLInputElement).blur();
        }
        e.stopPropagation();
      }}
      data-tip="Text size"
      aria-label="Text size"
      className="ninput field h-7 w-12 rounded-lg px-1.5 text-center text-xs"
    />
  );
}

function ToolBtn(props: {
  active: boolean;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      data-tip={props.title}
      aria-label={props.title.replace(/ \(.*\)$/, "")}
      aria-pressed={props.active || undefined}
      onClick={props.onClick}
      className={`icon-btn ${props.active ? "grad !text-white" : ""}`}
    >
      {props.children}
    </button>
  );
}
