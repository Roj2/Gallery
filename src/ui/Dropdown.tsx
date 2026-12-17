import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CaretDown, Check } from "@phosphor-icons/react";

export type DropdownOption<T extends string> = { value: T; label: string };

export function Dropdown<T extends string>(props: {
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  align?: "left" | "right";
  className?: string;
  title?: string;
  // Icon-only trigger for tight toolbars; the current choice moves into the tooltip.
  icon?: React.ReactNode;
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
      if (e.type === "scroll" && menuRef.current?.contains(e.target as Node)) return;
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
        maxHeight: window.innerHeight - rect.bottom - 14,
        overflowY: "auto",
        zIndex: 100,
        ...(align === "right"
          ? { right: Math.max(8, window.innerWidth - rect.right) }
          : { left: rect.left }),
      }
    : {};

  return (
    <div className={`relative ${props.className ?? ""}`}>
      {props.icon ? (
        <button
          ref={btnRef}
          data-tip={open ? undefined : `${props.title ?? ""}: ${selected?.label ?? ""}`}
          aria-label={`${props.title ?? ""}: ${selected?.label ?? ""}`}
          onClick={toggle}
          className={`icon-btn ${open ? "bg-fill text-ink" : ""}`}
        >
          {props.icon}
        </button>
      ) : (
        <button
          ref={btnRef}
          title={props.title}
          onClick={toggle}
          aria-haspopup="menu"
          aria-expanded={open}
          className="dropdown-trigger relative flex h-8 items-center gap-1.5 rounded-lg bg-fill px-3 text-xs font-semibold text-ink transition-colors hover:bg-fill-strong"
        >
          <span>{selected?.label ?? ""}</span>
          <CaretDown
            size={12}
            weight="bold"
            className={`text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </button>
      )}
      {open &&
        rect &&
        createPortal(
          <div
            ref={menuRef}
            style={menuStyle}
            className="menu dropdown-menu min-w-[11rem] text-[13px]"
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
                  className={`menu-item justify-between gap-3 ${active ? "font-semibold" : ""}`}
                >
                  {o.label}
                  {active && <Check size={14} weight="bold" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
}
