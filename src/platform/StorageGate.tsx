import { ArrowClockwise, FolderLock } from "@phosphor-icons/react";

const STEPS = [
  "Open Android Settings",
  "Go to Apps → Gallery → Permissions",
  'Turn on "All files access"',
];

export default function StorageGate(props: { onRetry: () => void }) {
  return (
    <main className="flex h-full flex-col items-center justify-center gap-5 px-8 text-center">
      <div className="grad flex h-16 w-16 items-center justify-center rounded-2xl text-white">
        <FolderLock size={30} />
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Gallery needs file access</h1>
        <p className="max-w-sm text-[15px] leading-relaxed text-muted">
          To find your photos and let you rename, edit and delete them, Gallery needs permission
          to read this device's storage.
        </p>
      </div>

      <ol className="w-full max-w-sm divide-y divide-separator overflow-hidden rounded-[14px] bg-elevated text-left">
        {STEPS.map((step, i) => (
          <li
            key={step}
            className="flex items-center gap-3 px-4 py-3 text-[15px]"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-fill text-xs font-semibold tabular-nums">
              {i + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>

      <button
        onClick={props.onRetry}
        className="btn btn-accent"
      >
        <ArrowClockwise size={18} /> Check again
      </button>

      <p className="text-xs text-muted">
        Gallery checks again automatically when you return from Settings.
      </p>
    </main>
  );
}
