import { useEffect, useRef } from "react";

const DISMISS_PX = 80;

export function Sheet(props: {
  label: string;
  header?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const startY = useRef<number | null>(null);

  useEffect(() => ref.current?.focus(), []);

  const drag = (y: number) => Math.max(0, y - (startY.current ?? y));
  const release = (dy: number) => {
    startY.current = null;
    if (dy > DISMISS_PX) return props.onClose();
    const el = ref.current!;
    el.style.transition = "transform 0.2s ease-out";
    el.style.transform = "";
  };

  return (
    <div className="dialog-wrap" onClick={props.onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={props.label}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="dialog outline-none"
      >
        <div
          className="touch-none px-5 pb-3 pt-2.5"
          onTouchStart={(e) => {
            startY.current = e.touches[0].clientY;
            ref.current!.style.transition = "none";
          }}
          onTouchMove={(e) => {
            ref.current!.style.transform = `translateY(${drag(e.touches[0].clientY)}px)`;
          }}
          onTouchEnd={(e) => release(drag(e.changedTouches[0].clientY))}
          onTouchCancel={() => release(0)}
        >
          <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-muted opacity-50" />
          {props.header}
        </div>
        <div onClick={props.onClose}>{props.children}</div>
      </div>
    </div>
  );
}

export function SheetItem(props: {
  icon: React.ReactNode;
  danger?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={props.onClick}
      className={`flex min-h-[52px] w-full items-center gap-5 px-6 text-left text-[16px] transition-colors active:bg-fill-strong ${
        props.danger ? "text-danger" : "text-ink"
      }`}
    >
      <span className={props.danger ? "" : "text-muted"}>{props.icon}</span>
      {props.children}
    </button>
  );
}
