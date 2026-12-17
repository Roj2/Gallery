import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CaretRight } from "@phosphor-icons/react";
import { useBackHandler } from "../platform/back";

type Package = { name: string; version: string; license: string; text: number };
type LicenseList = { texts: string[]; packages: Package[] };

export function Licenses(props: { onClose: () => void }) {
  const [list, setList] = useState<LicenseList | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Package | null>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listTop = useRef(0);

  useEffect(() => {
    fetch("/licenses.json")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setList, () => setFailed(true));
  }, []);

  const show = (p: Package) => {
    listTop.current = scrollRef.current!.scrollTop;
    setOpen(p);
  };
  useEffect(() => {
    backRef.current?.focus();
    if (scrollRef.current) scrollRef.current.scrollTop = open ? 0 : listTop.current;
  }, [open]);

  const back = () => (open ? setOpen(null) : props.onClose());
  useBackHandler(() => {
    back();
    return true;
  });
  const backFn = useRef(back);
  backFn.current = back;
  useEffect(() => {
    // Captured, so About and the screen under it do not react to the same key.
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") backFn.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return (
    <div
      className="dialog-wrap !z-[60]"
      onClick={(e) => {
        e.stopPropagation();
        props.onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="licenses-title"
        onClick={(e) => e.stopPropagation()}
        className="dialog flex h-[80vh] max-w-lg flex-col overflow-hidden"
      >
        <div className="flex items-center gap-2 border-b border-separator px-3 py-2.5">
          <button ref={backRef} onClick={back} aria-label="Back" className="icon-btn shrink-0">
            <ArrowLeft size={18} />
          </button>
          <h2 id="licenses-title" className="min-w-0 truncate text-[17px] font-semibold">
            {open ? open.name : "Open-source licenses"}
          </h2>
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          {failed && <p className="p-5 text-sm text-muted">The list of licenses could not be loaded.</p>}
          {!list && !failed && <p className="p-5 text-sm text-muted">Loading…</p>}
          {list && open && (
            <pre className="select-text whitespace-pre-wrap break-words p-5 font-sans text-xs leading-relaxed text-muted">
              {list.texts[open.text]}
            </pre>
          )}
          {list && !open && (
            <>
              <p className="px-5 pb-2 pt-4 text-sm leading-relaxed text-muted">
                Gallery is built with these {list.packages.length} packages. Their source code is on
                npmjs.com, crates.io and, for the Android parts, maven.google.com.
              </p>
              <ul className="pb-2">
                {list.packages.map((p) => (
                  <li key={`${p.name}@${p.version}`}>
                    <button
                      onClick={() => show(p)}
                      className="flex min-h-[44px] w-full items-center gap-3 px-5 py-2 text-left transition-colors hover:bg-fill focus-visible:bg-fill active:bg-fill-strong"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{p.name}</span>
                        <span className="block truncate text-xs text-muted">
                          {[p.version, p.license].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <CaretRight size={14} className="shrink-0 text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
