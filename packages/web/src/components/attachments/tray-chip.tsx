import { AlertCircleIcon, FileIcon, Loader2Icon, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PendingFile } from "./attachments.types";
import { formatBytes } from "./attachments.utils";

type TrayChipProps = {
  file: PendingFile;
  onView: () => void;
  /** Absent: no remove button (read-only). */
  onRemove?: () => void;
};

/** One file being attached: its thumbnail (or icon), name, size or state, and a remove button. */
export function TrayChip({ file: f, onView, onRemove }: TrayChipProps) {
  return (
    <li
      title={f.error ?? f.name}
      className={cn(
        "group flex h-9 max-w-56 items-center gap-2 rounded-md border bg-surface pr-1 pl-1 text-xs",
        f.status === "error" ? "border-danger/50 text-danger-ink" : "border-rule text-ink-2",
      )}
    >
      <span className="relative flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-[5px] bg-paper-2">
        {f.previewUrl ? (
          <button
            type="button"
            aria-label={`View ${f.name}`}
            title={`View ${f.name}`}
            onClick={onView}
            className="size-full cursor-zoom-in focus-visible:outline-2 focus-visible:outline-(--color-focus)"
          >
            <img src={f.previewUrl} alt="" className="size-full object-cover" />
          </button>
        ) : (
          <FileIcon className="size-3.5 text-muted-foreground" />
        )}
        {f.status === "uploading" && (
          <span className="absolute inset-0 flex items-center justify-center bg-surface/70">
            <Loader2Icon className="size-3.5 animate-spin text-ink-2" />
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate font-medium">{f.name}</span>
        <span className="num text-[10px] text-muted-foreground">
          {f.status === "error" ? (
            <span className="inline-flex items-center gap-0.5 text-danger-ink">
              <AlertCircleIcon className="size-2.5" /> {f.error}
            </span>
          ) : f.status === "uploading" ? (
            "Uploading…"
          ) : (
            formatBytes(f.size)
          )}
        </span>
      </span>
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove ${f.name}`}
          onClick={onRemove}
          className="ml-0.5 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-paper-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-(--color-focus)"
        >
          <XIcon className="size-3.5" />
        </button>
      )}
    </li>
  );
}
