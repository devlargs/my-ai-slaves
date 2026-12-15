import { useState } from "react";
import type { AttachmentsState } from "./attachments.types";
import { trayImages } from "./attachments.utils";
import { ImageViewer } from "./image-viewer";
import { TrayChip } from "./tray-chip";

type AttachmentTrayProps = {
  attachments: AttachmentsState;
  /** Show the files without their remove buttons. */
  readOnly?: boolean;
};

/** Chips for the files being attached to a message, with image thumbnails. */
export function AttachmentTray({ attachments, readOnly = false }: AttachmentTrayProps) {
  const [viewing, setViewing] = useState<string | null>(null);
  if (attachments.files.length === 0) return null;
  const images = trayImages(attachments.files);
  const viewIndex = images.findIndex((i) => i.key === viewing);
  return (
    <>
      <ImageViewer images={images} index={viewIndex} onIndex={(i) => setViewing(images[i]?.key ?? null)} />
      <ul className="flex flex-wrap gap-1.5" aria-label="Attached files">
        {attachments.files.map((f) => (
          <TrayChip key={f.key} file={f} onView={() => setViewing(f.key)} onRemove={readOnly ? undefined : () => attachments.remove(f.key)} />
        ))}
      </ul>
    </>
  );
}
