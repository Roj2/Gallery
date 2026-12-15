import { useEffect, useState } from "react";
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowUpRight,
  ArrowUUpLeft,
  ArrowUUpRight,
  Circle,
  Clock,
  Crop,
  Cursor,
  FlipHorizontal,
  FlipVertical,
  PencilSimple,
  Shapes,
  Square,
  TextT,
  Trash,
} from "@phosphor-icons/react";
import { COLORS, type Shape, type Tool } from "./editorShared";

const SHAPE_TOOLS = [
  { tool: "arrow", label: "Arrow", Icon: ArrowUpRight },
  { tool: "rect", label: "Box", Icon: Square },
  { tool: "ellipse", label: "Oval", Icon: Circle },
] as const;
type ShapeTool = (typeof SHAPE_TOOLS)[number]["tool"];
const isShapeTool = (t: Tool): t is ShapeTool => SHAPE_TOOLS.some((s) => s.tool === t);

const MAX_TEXT = 120;

// Phone layout: Cancel / undo-redo / Save on top, the photo, then one panel holding the active
// tool's options over the tool tabs. The options keep a fixed height so switching tools never
// resizes the canvas under the user's finger.
export function MobileEditor(props: {
  tool: Tool;
  setTool: (t: Tool) => void;
  selected: Shape | undefined;
  color: string;
  onColor: (c: string) => void;
  width: number;
  onWidth: (w: number) => void;
  fonts: string[];
  font: string;
  onFont: (f: string) => void;
  fontSize: number;
  onFontSize: (n: number) => void;
  cropReady: boolean;
  onApplyCrop: () => void;
  onRotate: (dir: 1 | -1) => void;
  onFlip: (horizontal: boolean) => void;
  onTimestamp: () => void;
  onDelete: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  canSave: boolean;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  const { tool, setTool, selected } = props;
  const [lastShape, setLastShape] = useState<ShapeTool>("arrow");
  useEffect(() => {
    if (isShapeTool(tool)) setLastShape(tool);
  }, [tool]);

  const text = selected ? selected.type === "text" : tool === "text";
  const stroke = selected ? !text : tool === "pen" || isShapeTool(tool);
  const size = Math.min(MAX_TEXT, props.fontSize);

  const swatches = (
    <div className="flex items-center justify-between">
      {COLORS.map((c) => (
        <button
          key={c}
          aria-label={`Colour ${c}`}
          aria-pressed={props.color === c}
          onClick={() => props.onColor(c)}
          className="flex h-11 w-11 items-center justify-center"
        >
          <Swatch active={props.color === c} background={c} />
        </button>
      ))}
      <label className="relative flex h-11 w-11 items-center justify-center">
        <Swatch
          active={!COLORS.includes(props.color)}
          background="conic-gradient(red, yellow, lime, cyan, blue, magenta, red)"
        />
        <input
          type="color"
          aria-label="Custom colour"
          value={props.color}
          onChange={(e) => props.onColor(e.target.value)}
          className="absolute inset-0 h-full w-full opacity-0"
        />
      </label>
    </div>
  );

  const deleteButton = selected && (
    <button
      aria-label="Delete selected"
      onClick={props.onDelete}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger transition-transform active:scale-95"
    >
      <Trash size={20} />
    </button>
  );

  return (
    <div className="inset-top fixed inset-0 z-50 flex flex-col bg-bg">
      <header className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-3">
        <button onClick={props.onCancel} className="btn-text -ml-1 justify-self-start !font-medium">
          Cancel
        </button>
        <div className="flex overflow-hidden rounded-full bg-fill">
          <HistoryButton label="Undo" disabled={!props.canUndo} onClick={props.onUndo}>
            <ArrowUUpLeft size={20} weight="bold" />
          </HistoryButton>
          <div className="my-2.5 w-px bg-separator" />
          <HistoryButton label="Redo" disabled={!props.canRedo} onClick={props.onRedo}>
            <ArrowUUpRight size={20} weight="bold" />
          </HistoryButton>
        </div>
        <button
          onClick={props.onSave}
          disabled={props.saving || !props.canSave}
          className="btn-text btn-text-accent -mr-1 justify-self-end"
        >
          {props.saving ? "Saving…" : "Save"}
        </button>
      </header>

      {props.children}

      <div className="inset-bottom shrink-0 rounded-t-[20px] bg-elevated shadow-sheet">
        <div className="flex h-[116px] flex-col justify-center gap-1.5 px-4 pt-2">
          {stroke && (
            <>
              <div className="flex h-11 items-center gap-3">
                {!selected && isShapeTool(tool) && (
                  <div className="flex shrink-0 rounded-[10px] bg-fill-strong p-0.5">
                    {SHAPE_TOOLS.map(({ tool: t, label, Icon }) => (
                      <button
                        key={t}
                        aria-label={label}
                        aria-pressed={tool === t}
                        onClick={() => setTool(t)}
                        className={`flex h-10 w-11 items-center justify-center rounded-lg transition-colors ${
                          tool === t ? "bg-elevated text-ink shadow-sm" : "text-muted"
                        }`}
                      >
                        <Icon size={20} />
                      </button>
                    ))}
                  </div>
                )}
                <Slider
                  label="Line width"
                  min={1}
                  max={12}
                  value={props.width}
                  onChange={props.onWidth}
                />
                {deleteButton}
              </div>
              {swatches}
            </>
          )}

          {text && (
            <>
              <div className="flex h-11 items-center gap-3">
                <select
                  value={props.font}
                  onChange={(e) => props.onFont(e.target.value)}
                  aria-label="Font"
                  className="select h-10 w-28 shrink-0 truncate rounded-[10px] bg-fill-strong px-3 text-sm text-ink outline-none"
                  style={{ fontFamily: props.font }}
                >
                  {props.fonts.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <Slider
                  label="Text size"
                  min={8}
                  max={MAX_TEXT}
                  value={size}
                  onChange={props.onFontSize}
                />
                {deleteButton || (
                  <button
                    onClick={props.onTimestamp}
                    className="flex h-10 shrink-0 items-center gap-1.5 rounded-[10px] bg-fill-strong px-3 text-sm font-medium text-ink transition-transform active:scale-95"
                  >
                    <Clock size={18} /> Date
                  </button>
                )}
              </div>
              {swatches}
            </>
          )}

          {!selected && tool === "crop" && (
            <>
              <div className="grid grid-cols-4">
                {[
                  { label: "Left", name: "Rotate left", Icon: ArrowCounterClockwise, run: () => props.onRotate(-1) },
                  { label: "Right", name: "Rotate right", Icon: ArrowClockwise, run: () => props.onRotate(1) },
                  { label: "Mirror", name: "Flip horizontally", Icon: FlipHorizontal, run: () => props.onFlip(true) },
                  { label: "Flip", name: "Flip vertically", Icon: FlipVertical, run: () => props.onFlip(false) },
                ].map(({ label, name, Icon, run }) => (
                  <button
                    key={name}
                    aria-label={name}
                    onClick={run}
                    className="flex h-[52px] flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium text-ink transition-colors active:bg-fill-strong"
                  >
                    <Icon size={22} />
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex h-11 items-center justify-center">
                {props.cropReady ? (
                  <button onClick={props.onApplyCrop} className="btn-text btn-text-accent">
                    Crop to selection
                  </button>
                ) : (
                  <p className="text-[13px] text-muted">Drag across the photo to choose an area</p>
                )}
              </div>
            </>
          )}

          {!selected && tool === "select" && (
            <p className="text-center text-[13px] text-muted">
              Tap something you added to move, resize or delete it
            </p>
          )}
        </div>

        <nav className="flex px-2 pb-1.5 pt-1">
          <ToolTab label="Select" active={tool === "select"} onClick={() => setTool("select")}>
            <Cursor size={22} />
          </ToolTab>
          <ToolTab label="Draw" active={tool === "pen"} onClick={() => setTool("pen")}>
            <PencilSimple size={22} />
          </ToolTab>
          <ToolTab label="Shapes" active={isShapeTool(tool)} onClick={() => setTool(lastShape)}>
            <Shapes size={22} />
          </ToolTab>
          <ToolTab label="Text" active={tool === "text"} onClick={() => setTool("text")}>
            <TextT size={22} />
          </ToolTab>
          <ToolTab label="Crop" active={tool === "crop"} onClick={() => setTool("crop")}>
            <Crop size={22} />
          </ToolTab>
        </nav>
      </div>
    </div>
  );
}

function Swatch(props: { active: boolean; background: string }) {
  return (
    <span
      className={`h-7 w-7 rounded-full shadow-[inset_0_0_0_1px_rgb(128_128_128/0.4)] transition-transform ${
        props.active ? "scale-110 ring-2 ring-ink ring-offset-[3px] ring-offset-elevated" : ""
      }`}
      style={{ background: props.background }}
    />
  );
}

function Slider(props: {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (n: number) => void;
}) {
  const p = ((props.value - props.min) / (props.max - props.min)) * 100;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <input
        type="range"
        min={props.min}
        max={props.max}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
        aria-label={props.label}
        className="slider min-w-0 flex-1"
        style={{ "--p": `${p}%` } as React.CSSProperties}
      />
      <span className="w-7 shrink-0 text-right text-[13px] tabular-nums text-muted">{props.value}</span>
    </div>
  );
}

function HistoryButton(props: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="flex h-11 w-12 items-center justify-center text-ink transition-colors active:bg-fill-strong disabled:text-muted disabled:opacity-40"
    >
      {props.children}
    </button>
  );
}

function ToolTab(props: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={props.onClick}
      aria-pressed={props.active}
      className={`flex min-h-[54px] min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium ${
        props.active ? "text-ink" : "text-muted"
      }`}
    >
      <span
        className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors ${
          props.active ? "bg-fill-strong" : ""
        }`}
      >
        {props.children}
      </span>
      {props.label}
    </button>
  );
}
