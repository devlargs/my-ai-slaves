import type { Attachment } from "@my-ai-slaves/shared";
import type { ClipboardEvent } from "react";

/** One file in the tray: uploading, uploaded (has `attachment`) or failed. */
export interface PendingFile {
  key: string;
  name: string;
  size: number;
  /** Local preview for images, revoked when removed. */
  previewUrl: string | null;
  status: "uploading" | "ready" | "error";
  attachment: Attachment | null;
  error: string | null;
}

export interface ViewerImage {
  key: string;
  src: string;
  name: string;
  size: number;
}

/** What `useAttachments` gives a message box. */
export interface AttachmentsState {
  files: PendingFile[];
  add: (incoming: File[]) => void;
  remove: (key: string) => void;
  /** Empty the tray. */
  clear: () => void;
  /** Empty the tray, or put already-uploaded files back in it (e.g. a prompt's saved ones). */
  reset: (to?: Attachment[]) => void;
  /** Attach pasted files/images; plain-text pastes go through untouched. */
  onPaste: (e: ClipboardEvent) => void;
  /** The uploaded attachment ids to send with the message. */
  ids: string[];
  uploading: boolean;
  failed: boolean;
}
