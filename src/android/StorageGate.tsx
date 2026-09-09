import { FolderLock, RefreshCw } from "lucide-react";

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
        <h1 className="text-xl font-semibold">Gallery needs file access</h1>
        <p className="max-w-sm text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">
          To find your photos and let you rename, edit and delete them, Gallery needs permission
          to read this device's storage.
        </p>
      </div>

      <ol className="w-full max-w-sm space-y-2 text-left">
        {STEPS.map((step, i) => (
          <li
            key={step}
            className="flex items-center gap-3 rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm dark:border-neutral-700"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-200 text-xs font-semibold tabular-nums dark:bg-neutral-700">
              {i + 1}
            </span>
            <span className="text-neutral-600 dark:text-neutral-300">{step}</span>
          </li>
        ))}
      </ol>

      <button
        onClick={props.onRetry}
        className="grad flex min-h-11 items-center gap-2 rounded-xl px-5 font-medium text-white transition-all hover:brightness-110 active:scale-95"
      >
        <RefreshCw size={18} /> Check again
      </button>

      <p className="text-xs text-neutral-400 dark:text-neutral-500">
        Gallery checks again automatically when you return from Settings.
      </p>
    </main>
  );
}
