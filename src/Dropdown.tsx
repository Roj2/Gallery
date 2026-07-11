import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export type DropdownOption<T extends string> = { value: T; label: string };

export function Dropdown<T extends string>(props: {
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  align?: "left" | "right";
  className?: string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (
        !btnRef.current?.contains(e.target as Node) &&
        !menuRef.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    const dismiss = (e: Event) => {
      if (e.type === "keydown" && (e as KeyboardEvent).key !== "Escape") return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", dismiss);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", dismiss);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [open]);

  const toggle = () => {
    if (!open && btnRef.current) setRect(btnRef.current.getBoundingClientRect());
    setOpen((o) => !o);
  };

  const selected = props.options.find((o) => o.value === props.value);
  const align = props.align ?? "right";
  const menuStyle: React.CSSProperties = rect
    ? {
        position: "fixed",
        top: rect.bottom + 6,
        zIndex: 100,
        ...(align === "right"
          ? { right: Math.max(8, window.innerWidth - rect.right) }
          : { left: rect.left }),
      }
    : {};

  return (
    <div className={`relative ${props.className ?? ""}`}>
      <button
        ref={btnRef}
        title={props.title}
        onClick={toggle}
        className="flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white/70 px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800/70 dark:text-neutral-200 dark:hover:bg-neutral-700"
      >
        <span>{selected?.label ?? ""}</span>
        <ChevronDown
          size={14}
          className={`text-neutral-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            ref={menuRef}
            style={menuStyle}
            className="dropdown-menu min-w-[10rem] overflow-hidden rounded-xl border border-neutral-200 bg-white/95 p-1 text-xs shadow-xl backdrop-blur-md dark:border-neutral-700 dark:bg-neutral-800/95"
          >
            {props.options.map((o) => {
              const active = o.value === props.value;
              return (
                <button
                  key={o.value}
                  onClick={() => {
                    props.onChange(o.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                    active
                      ? "bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-700 dark:text-white"
                      : "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-700/60"
                  }`}
                >
                  {o.label}
                  {active && <Check size={13} className="text-fuchsia-500" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
}
