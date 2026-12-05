import { CircleCheckIcon, CircleXIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linkified } from "@/components/linkified";

export type GraphToast = { id: number; ok: boolean; title: string; message?: string };

/** How long a success stays up; a failure stays until it's closed (its message may need reading). */
const SUCCESS_MS = 4000;
/** At most this many at once: the oldest go first. */
const MAX = 4;

/** The commit graph's corner alerts: one per action that ran (green when it worked, red when it didn't). */
export function useGraphToasts() {
  const [toasts, setToasts] = useState<GraphToast[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (ok: boolean, title: string, message?: string) => {
      const id = nextId.current++;
      setToasts((list) => [...list, { id, ok, title, message }].slice(-MAX));
      if (ok) timers.current.set(id, setTimeout(() => dismiss(id), SUCCESS_MS));
    },
    [dismiss],
  );

  const clear = useCallback(() => {
    for (const timer of timers.current.values()) clearTimeout(timer);
    timers.current.clear();
    setToasts([]);
  }, []);

  useEffect(() => clear, [clear]);

  return { toasts, notify, dismiss, clear };
}

/** Stacked in the top-right corner, newest at the bottom. */
export function GraphToasts({ toasts, onDismiss }: { toasts: GraphToast[]; onDismiss: (id: number) => void }) {
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed top-4 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.ok ? "status" : "alert"}
          className="pointer-events-auto flex overflow-hidden rounded-lg border border-rule bg-popover text-popover-foreground shadow-float"
        >
          <div className={`flex w-9 shrink-0 items-center justify-center text-white ${t.ok ? "bg-success" : "bg-danger"}`}>
            {t.ok ? <CircleCheckIcon className="size-4" /> : <CircleXIcon className="size-4" />}
          </div>
          <div className="min-w-0 flex-1 px-3 py-2.5">
            <p className="truncate text-sm font-medium">{t.title}</p>
            {t.message && (
              <p className="scroll-quiet mt-0.5 max-h-40 overflow-y-auto text-xs leading-snug break-words whitespace-pre-wrap text-muted-foreground">
                <Linkified text={t.message} />
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close"
            className="m-1.5 flex size-6 shrink-0 cursor-pointer items-center justify-center self-start rounded-md text-muted-foreground hover:bg-paper-2 hover:text-ink"
            onClick={() => onDismiss(t.id)}
          >
            <XIcon className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
