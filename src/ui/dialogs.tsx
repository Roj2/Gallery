import { useEffect, useRef, useState } from "react";
import { useBackHandler } from "../platform/back";

type Ask = { title: string; body?: string; action: string; danger?: boolean };
type Request = Ask & { cancel: boolean; answer: (ok: boolean) => void };

let show: ((r: Request | null) => void) | null = null;

// Not window.confirm: the dialog plugin replaces it with one that returns a promise, which is
// always truthy, so every `if (!confirm(...)) return` went straight ahead without asking.
export function askConfirm(ask: Ask): Promise<boolean> {
  return new Promise((answer) => (show ? show({ ...ask, cancel: true, answer }) : answer(false)));
}

export function showMessage(title: string, body: string) {
  show?.({ title, body, action: "OK", cancel: false, answer: () => {} });
}

export const showError = (title: string, error: unknown) => showMessage(title, String(error));

export function DialogHost() {
  const [request, setRequest] = useState<Request | null>(null);
  useEffect(() => {
    show = setRequest;
    return () => {
      show = null;
    };
  }, []);
  if (!request) return null;
  return (
    <AlertCard
      request={request}
      onAnswer={(ok) => {
        setRequest(null);
        request.answer(ok);
      }}
    />
  );
}

function AlertCard(props: { request: Request; onAnswer: (ok: boolean) => void }) {
  const { request, onAnswer } = props;
  const safe = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const answer = useRef(onAnswer);
  answer.current = onAnswer;

  useBackHandler(() => {
    onAnswer(false);
    return true;
  });

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    safe.current?.focus();
    // Captured, so the screen underneath never sees a key meant for the dialog: Delete or an
    // arrow would otherwise still act on the photo behind it.
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") answer.current(false);
      else if (e.key === "Tab") {
        e.preventDefault();
        const buttons = [...card.current!.querySelectorAll("button")];
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[(i + 1) % buttons.length].focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      before?.focus?.();
    };
  }, []);

  return (
    <div className="dialog-wrap centred !z-[70]" onClick={() => onAnswer(false)}>
      <div
        ref={card}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="alert-title"
        aria-describedby={request.body ? "alert-body" : undefined}
        onClick={(e) => e.stopPropagation()}
        className="dialog max-w-sm px-5 pb-3 pt-5"
      >
        <h2 id="alert-title" className="break-words text-[17px] font-semibold leading-snug">
          {request.title}
        </h2>
        {request.body && (
          <p id="alert-body" className="mt-2 break-words text-sm leading-relaxed text-muted">
            {request.body}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-1">
          {request.cancel && (
            <button ref={safe} onClick={() => onAnswer(false)} className="btn-text hover:bg-fill">
              Cancel
            </button>
          )}
          <button
            ref={request.cancel ? undefined : safe}
            onClick={() => onAnswer(true)}
            className={`btn-text hover:bg-fill ${request.danger ? "!text-danger" : "btn-text-accent"}`}
          >
            {request.action}
          </button>
        </div>
      </div>
    </div>
  );
}
