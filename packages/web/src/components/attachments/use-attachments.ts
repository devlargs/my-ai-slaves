import { type Attachment, ATTACHMENT_LIMITS } from "@my-ai-slaves/shared";
import { type ClipboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { addDraftFile, loadDraftFiles, saveDraftFiles } from "@/lib/draft-files";
import type { AttachmentsState, PendingFile } from "./attachments.types";
import { readyAttachments, readyFile, uploadError } from "./attachments.utils";

let counter = 0;

/** Only previews made here (blob: URLs) need freeing; saved files preview from the server. */
const revoke = (f: PendingFile) => {
  if (f.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(f.previewUrl);
};

/**
 * Upload-as-you-attach. Paste (⌘V an image or file), drop, or pick files; each one uploads right
 * away so sending is instant. `ids` are the uploaded attachment ids to send with the message.
 * With `draft` (the box's draft storage key) the uploaded files are kept with the unsent draft, so
 * they are still there after switching pages; an upload that ends after the box closed is kept too.
 */
export function useAttachments(initial: Attachment[] = [], draft?: string): AttachmentsState {
  const [files, setFiles] = useState<PendingFile[]>(() => (draft ? loadDraftFiles(draft) : initial).map(readyFile));
  const mounted = useRef(true);
  /** Files removed (or cleared) before their upload ended: never saved back. */
  const dropped = useRef(new Set<string>());
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!draft) return;
    saveDraftFiles(draft, readyAttachments(files));
  }, [draft, files]);

  const add = useCallback((incoming: File[]) => {
    if (incoming.length === 0) return;
    setFiles((current) => {
      const room = ATTACHMENT_LIMITS.maxFiles - current.length;
      if (room <= 0) return current;
      const accepted = incoming.slice(0, room);

      const next = accepted.map((file): PendingFile => {
        const key = `f${++counter}`;
        const tooBig = file.size > ATTACHMENT_LIMITS.maxBytes;
        const pending: PendingFile = {
          key,
          name: file.name || "pasted-image.png",
          size: file.size,
          previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
          status: tooBig ? "error" : "uploading",
          attachment: null,
          error: tooBig ? "Larger than 20 MB" : null,
        };
        if (!tooBig) {
          api
            .uploadAttachment(file)
            .then((attachment) => {
              if (draft && !mounted.current && !dropped.current.has(key)) addDraftFile(draft, attachment);
              setFiles((list) => list.map((f) => (f.key === key ? { ...f, status: "ready", attachment } : f)));
            })
            .catch((e: unknown) =>
              setFiles((list) => list.map((f) => (f.key === key ? { ...f, status: "error", error: uploadError(e) } : f))),
            );
        }
        return pending;
      });
      return [...current, ...next];
    });
  }, [draft]);

  const remove = useCallback((key: string) => {
    setFiles((list) => {
      const gone = list.find((f) => f.key === key);
      if (gone) revoke(gone);
      dropped.current.add(key);
      return list.filter((f) => f.key !== key);
    });
  }, []);

  /** Empty the tray, or put already-uploaded files back in it (e.g. a prompt's saved ones). */
  const reset = useCallback((to: Attachment[] = []) => {
    setFiles((list) => {
      for (const f of list) {
        revoke(f);
        dropped.current.add(f.key);
      }
      return to.map(readyFile);
    });
  }, []);
  const clear = useCallback(() => reset(), [reset]);

  /** Attach pasted files/images; plain-text pastes go through untouched. */
  const onPaste = useCallback(
    (e: ClipboardEvent) => {
      const pasted = Array.from(e.clipboardData.files);
      if (pasted.length === 0) return;
      e.preventDefault();
      add(pasted.map((f, i) => (f.name ? f : new File([f], `pasted-image-${i + 1}.png`, { type: f.type }))));
    },
    [add],
  );

  return {
    files,
    add,
    remove,
    clear,
    reset,
    onPaste,
    ids: files.filter((f) => f.status === "ready" && f.attachment).map((f) => (f.attachment as Attachment).id),
    uploading: files.some((f) => f.status === "uploading"),
    failed: files.some((f) => f.status === "error"),
  };
}
