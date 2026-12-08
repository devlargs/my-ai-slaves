import { type DragEvent, type ReactNode, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { AttachmentsState } from "./attachments.types";

type DropZoneProps = {
  attachments: AttachmentsState;
  className?: string;
  children: ReactNode;
};

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

/** Wraps an input area: highlights while files are dragged over it and attaches dropped files. */
export function DropZone({ attachments, className, children }: DropZoneProps) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  return (
    <div
      className={cn("relative", className)}
      onDragEnter={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current += 1;
        setOver(true);
      }}
      onDragOver={(e) => {
        if (hasFiles(e)) e.preventDefault();
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        attachments.add(Array.from(e.dataTransfer.files));
      }}
    >
      {children}
      {over && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-signal/60 bg-signal-soft/80 text-[13px] font-medium text-signal-ink">
          Drop to attach
        </div>
      )}
    </div>
  );
}
