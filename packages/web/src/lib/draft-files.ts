import { Attachment } from "@my-ai-slaves/shared";
import { storageGet, storageRemove, storageSet } from "@/lib/utils";

/**
 * The files attached to a message box that wasn't sent yet (pasted, dropped or picked), kept next to its
 * draft text so they survive switching pages (and restarts). Only uploaded ones are kept: they are
 * already on the server, so the box just shows them again.
 */
const storeKey = (draftStorageKey: string) => `${draftStorageKey}.files`;

export function loadDraftFiles(draftStorageKey: string): Attachment[] {
  try {
    const list: unknown = JSON.parse(storageGet(storeKey(draftStorageKey)) ?? "[]");
    if (!Array.isArray(list)) return [];
    return list.flatMap((x) => {
      const parsed = Attachment.safeParse(x);
      return parsed.success ? [parsed.data] : [];
    });
  } catch {
    return [];
  }
}

export function saveDraftFiles(draftStorageKey: string, files: Attachment[]): void {
  if (files.length === 0) storageRemove(storeKey(draftStorageKey));
  else storageSet(storeKey(draftStorageKey), JSON.stringify(files));
}

/** An upload that finished after its box was closed: add it to the saved list (once). */
export function addDraftFile(draftStorageKey: string, file: Attachment): void {
  const list = loadDraftFiles(draftStorageKey);
  if (!list.some((a) => a.id === file.id)) saveDraftFiles(draftStorageKey, [...list, file]);
}

export function clearDraftFiles(draftStorageKey: string): void {
  storageRemove(storeKey(draftStorageKey));
}
