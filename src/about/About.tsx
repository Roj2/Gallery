import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowsClockwise,
  ArrowSquareOut,
  Bug,
  CaretRight,
  Code,
  DownloadSimple,
  Scales,
  Scroll,
  User,
  X,
} from "@phosphor-icons/react";
import appIcon from "../../src-tauri/app-icon.svg";
import { openUrl } from "@tauri-apps/plugin-opener";
import { showError } from "../ui/dialogs";
import { Licenses } from "./Licenses";
import { REPO } from "./release";
import type { useUpdater } from "./updater";

const BLURB =
  "A fast, local photo viewer with a filmstrip and a built-in annotation editor. Your photos are read straight from your folders — nothing is uploaded, imported, or catalogued anywhere.";

// Every address here also has to be allowed in src-tauri/capabilities/default.json.
const LINKS = [
  { Icon: User, label: "Author", value: "Rogie Tacder", url: "https://rogie.tacder.dev" },
  { Icon: Code, label: "Source code", value: "GitHub", url: REPO },
  { Icon: Scales, label: "License", value: "MIT", url: `${REPO}/blob/master/LICENSE` },
  { Icon: Bug, label: "Report a problem", value: "", url: `${REPO}/issues` },
];

const open = (url: string) => openUrl(url).catch((err) => showError("Couldn't open the page", err));

export function About(props: {
  version: string;
  touch: boolean;
  updater: ReturnType<typeof useUpdater>;
  onClose: () => void;
}) {
  const { onClose } = props;
  const { update, progress, install, checkNow } = props.updater;
  const [checking, setChecking] = useState(false);
  const [licenses, setLicenses] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const view = {
    version: props.version ? `Version ${props.version}` : "Version unknown",
    update: {
      available: !!update,
      busy: checking || progress !== null,
      label: checking
        ? "Checking…"
        : progress !== null
        ? `Downloading ${progress}%`
        : update
        ? `Update to ${update.version}`
        : "Check for updates",
      onClick: async () => {
        if (update) return install(update);
        setChecking(true);
        await checkNow();
        setChecking(false);
      },
    },
    onLicenses: () => setLicenses(true),
    onClose,
  };
  return (
    <>
      {props.touch ? <AboutPage {...view} /> : <AboutDialog {...view} />}
      {licenses && <Licenses onClose={() => setLicenses(false)} />}
    </>
  );
}

type View = {
  version: string;
  update: { available: boolean; busy: boolean; label: string; onClick: () => void };
  onLicenses: () => void;
  onClose: () => void;
};

function AboutPage(props: View) {
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => backRef.current?.focus(), []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-title"
      className="app-insets fixed inset-0 z-50 flex flex-col bg-bg"
    >
      <div className="flex shrink-0 items-center px-1.5 py-1">
        <button ref={backRef} onClick={props.onClose} aria-label="Back" className="icon-btn">
          <ArrowLeft size={22} />
        </button>
        <h1 id="about-title" className="px-2 text-[17px] font-semibold">
          About
        </h1>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8">
        <div className="flex flex-col items-center pb-8 pt-6 text-center">
          <img src={appIcon} alt="" draggable={false} className="h-24 w-24" />
          <div className="mt-4 text-2xl font-bold tracking-tight">Gallery</div>
          <div className="mt-0.5 text-[13px] tabular-nums text-muted">{props.version}</div>
        </div>

        <div className="divide-y divide-separator overflow-hidden rounded-2xl bg-elevated">
          <Row
            icon={
              props.update.available ? (
                <DownloadSimple size={22} />
              ) : (
                <ArrowsClockwise
                  size={22}
                  className={props.update.busy ? "animate-spin motion-reduce:animate-none" : ""}
                />
              )
            }
            end={props.update.available && <span className="block h-2.5 w-2.5 rounded-full bg-danger" />}
            disabled={props.update.busy}
            onClick={props.update.onClick}
          >
            {props.update.label}
          </Row>
        </div>

        <h2 className="px-4 pb-2 pt-7 text-[13px] font-medium text-muted">About the app</h2>
        <div className="divide-y divide-separator overflow-hidden rounded-2xl bg-elevated">
          {LINKS.map(({ Icon, label, value, url }) => (
            <Row
              key={label}
              icon={<Icon size={22} />}
              value={value}
              end={<ArrowSquareOut size={16} />}
              onClick={() => open(url)}
            >
              {label}
            </Row>
          ))}
          <Row icon={<Scroll size={22} />} end={<CaretRight size={16} />} onClick={props.onLicenses}>
            Open-source licenses
          </Row>
        </div>

        <p className="px-4 pt-6 text-[13px] leading-relaxed text-muted">{BLURB}</p>
      </div>
    </div>
  );
}

function Row(props: {
  icon: React.ReactNode;
  value?: string;
  end?: React.ReactNode;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={props.onClick}
      disabled={props.disabled}
      className="flex min-h-[56px] w-full items-center gap-4 px-4 text-left text-[16px] transition-colors focus-visible:bg-fill-strong active:bg-fill-strong disabled:text-muted"
    >
      <span className="text-muted">{props.icon}</span>
      <span className="flex-1">{props.children}</span>
      {props.value && <span className="text-[15px] text-muted">{props.value}</span>}
      <span className="text-muted">{props.end}</span>
    </button>
  );
}

function AboutDialog(props: View) {
  return (
    <div onClick={props.onClose} className="dialog-wrap">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
        onClick={(e) => e.stopPropagation()}
        className="dialog max-w-sm p-6"
      >
        <div className="flex items-start gap-3">
          <img src={appIcon} alt="" draggable={false} className="h-12 w-12 shrink-0" />
          <div className="min-w-0 flex-1">
            <h2 id="about-title" className="text-xl font-bold leading-tight tracking-tight">
              Gallery
            </h2>
            <p className="text-xs tabular-nums text-muted">{props.version}</p>
          </div>
          <button onClick={props.onClose} data-tip="Close" aria-label="Close" className="icon-btn -mr-1 -mt-1">
            <X size={17} />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-muted">{BLURB}</p>

        <div className="mt-5 divide-y divide-separator overflow-hidden rounded-xl bg-surface-2 text-sm">
          {LINKS.map(({ label, value, url }) => (
            <DialogRow key={label} value={value} end={<ArrowSquareOut size={14} />} onClick={() => open(url)}>
              {label}
            </DialogRow>
          ))}
          <DialogRow end={<CaretRight size={14} />} onClick={props.onLicenses}>
            Open-source licenses
          </DialogRow>
        </div>

        <button
          disabled={props.update.busy}
          onClick={props.update.onClick}
          className={`btn mt-4 w-full tabular-nums ${props.update.available ? "btn-accent" : "btn-gray !bg-fill-strong"}`}
        >
          {props.update.label}
        </button>
      </div>
    </div>
  );
}

function DialogRow(props: {
  value?: string;
  end: React.ReactNode;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={props.onClick}
      className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-fill focus-visible:bg-fill"
    >
      <span className="flex-1 font-medium">{props.children}</span>
      {props.value && <span className="text-muted">{props.value}</span>}
      <span className="text-muted">{props.end}</span>
    </button>
  );
}
