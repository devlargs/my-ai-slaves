import { type Attachment, PREVIEWABLE_IMAGE_TYPES } from "@my-ai-slaves/shared";
import type { PendingFile, ViewerImage } from "./attachments.types";

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

/** Where the server serves an uploaded file. */
export const attachmentUrl = (id: string): string => `/api/attachments/${id}`;

export const isPreviewable = (a: Attachment): boolean => PREVIEWABLE_IMAGE_TYPES.includes(a.mime);

/** A file that's already uploaded (e.g. saved with a prompt), shown in the tray as ready. */
export function readyFile(a: Attachment): PendingFile {
  return {
    key: `a-${a.id}`,
    name: a.name,
    size: a.size,
    previewUrl: isPreviewable(a) ? attachmentUrl(a.id) : null,
    status: "ready",
    attachment: a,
    error: null,
  };
}

/** The uploaded files of a tray (the ones to send or keep with a draft). */
export function readyAttachments(files: PendingFile[]): Attachment[] {
  return files.flatMap((f) => (f.status === "ready" && f.attachment ? [f.attachment] : []));
}

/** The tray's files with a preview, for the image viewer. */
export function trayImages(files: PendingFile[]): ViewerImage[] {
  return files
    .filter((f) => f.previewUrl)
    .map((f) => ({ key: f.key, src: f.previewUrl as string, name: f.name, size: f.size }));
}

/** A sent message's images, for the image viewer. */
export function attachmentImages(files: Attachment[]): ViewerImage[] {
  return files.filter(isPreviewable).map((a) => ({ key: a.id, src: attachmentUrl(a.id), name: a.name, size: a.size }));
}

/** The viewer's next index, `by` steps on, wrapping around. */
export const stepIndex = (index: number, by: number, count: number): number => (index + by + count) % count;

/** Whether the tray still holds exactly the files saved with a prompt. */
export function sameFiles(attachments: { files: PendingFile[] }, saved: Attachment[]): boolean {
  const ids = attachments.files.map((f) => f.attachment?.id ?? f.key);
  return ids.length === saved.length && ids.every((id, i) => id === saved[i]?.id);
}

/** Why an upload failed, as shown on its chip. */
export const uploadError = (e: unknown): string => (e instanceof Error ? e.message : String(e));
