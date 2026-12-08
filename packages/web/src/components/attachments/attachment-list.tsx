import type { Attachment } from "@my-ai-slaves/shared";
import { FileIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { attachmentImages, attachmentUrl, formatBytes, isPreviewable } from "./attachments.utils";
import { ImageViewer } from "./image-viewer";

type AttachmentListProps = { files: Attachment[]; className?: string };

/** Read-only list of files already sent with a task or reply. Images open in the in-app viewer. */
export function AttachmentList({ files, className }: AttachmentListProps) {
  const [viewing, setViewing] = useState<string | null>(null);
  if (files.length === 0) return null;
  const images = attachmentImages(files);
  const viewIndex = images.findIndex((i) => i.key === viewing);
  return (
    <>
      <ImageViewer images={images} index={viewIndex} onIndex={(i) => setViewing(images[i]?.key ?? null)} />
      <ul className={cn("flex flex-wrap gap-1.5", className)}>
        {files.map((a) => (
          <li key={a.id}>
            {isPreviewable(a) ? (
              <button
                type="button"
                onClick={() => setViewing(a.id)}
                aria-label={`View ${a.name}`}
                title={`${a.name} · ${formatBytes(a.size)}`}
                className="block size-14 cursor-zoom-in overflow-hidden rounded-md border border-rule bg-paper-2 transition-colors hover:border-rule-strong focus-visible:outline-2 focus-visible:outline-(--color-focus)"
              >
                <img src={attachmentUrl(a.id)} alt={a.name} className="size-full object-cover" />
              </button>
            ) : (
              <span
                title={a.name}
                className="flex h-8 max-w-56 items-center gap-1.5 rounded-md border border-rule bg-surface px-2 text-xs text-ink-2"
              >
                <FileIcon className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{a.name}</span>
                <span className="num shrink-0 text-[10px] text-muted-foreground">{formatBytes(a.size)}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
