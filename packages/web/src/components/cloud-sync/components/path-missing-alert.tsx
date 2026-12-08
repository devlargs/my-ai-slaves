import { TriangleAlertIcon, XIcon } from "lucide-react";
import { type ReactElement, useState } from "react";
import { useStore } from "@/lib/store";

// Closing the alert hides it until the app is opened again (kept in memory only, not saved).
let pathMissingDismissed = false;

/** "2 repos need their path on this PC", linking to the first one (Repos page). Can be closed for this session. */
export function PathMissingAlert(): ReactElement | null {
  const cloud = useStore((s) => s.cloud);
  const [dismissed, setDismissed] = useState(pathMissingDismissed);
  const missing = cloud?.pathMissing;
  if (dismissed || !missing || missing.count === 0) return null;
  const machine = cloud?.machineName ?? "computer";
  return (
    <div className="px-4 pt-3 lg:px-8">
      <div className="flex items-start gap-1.5 rounded-md bg-warning-soft py-1.5 pr-1.5 pl-2.5 text-xs text-warning-ink" role="status">
        <a
          href={`#/repos?repo=${encodeURIComponent(missing.firstRepoId ?? "")}`}
          className="flex min-w-0 flex-1 items-start gap-1.5 hover:underline focus-visible:outline-2 focus-visible:outline-(--color-focus)"
        >
          <TriangleAlertIcon className="mt-px size-3.5 shrink-0" />
          <span>
            {missing.count === 1 ? "1 repo needs its path" : `${missing.count} repos need their path`} on this {machine}.
            Set {missing.count === 1 ? "it" : "them"} on the Repos page.
          </span>
        </a>
        <button
          type="button"
          aria-label="Close"
          title="Close (shows again next time the app opens)"
          onClick={() => {
            pathMissingDismissed = true;
            setDismissed(true);
          }}
          className="-my-0.5 shrink-0 rounded-sm p-0.5 opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
        >
          <XIcon className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
