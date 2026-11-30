import { describe, expect, it } from "vitest";
import { addDraftFile, clearDraftFiles, loadDraftFiles, saveDraftFiles } from "@/lib/draft-files";
import { draftKey, forgetDraft } from "@/pages/queue/drafts";
import { memoryStorage } from "./memory-storage";

const storage = memoryStorage();
const shot = { id: "0b6f3c1e-8d2a-4c5b-9e7f-1a2b3c4d5e6f", name: "pasted-image-1.png", mime: "image/png", size: 1234 };
const log = { id: "7c9e6679-7425-40de-944b-e07fc1f90ae7", name: "log.txt", mime: "text/plain", size: 10 };

describe("draft files", () => {
  it("keeps a box's attached files until it is sent", () => {
    const key = draftKey("composer");
    expect(loadDraftFiles(key)).toEqual([]);
    saveDraftFiles(key, [shot]);
    expect(loadDraftFiles(key)).toEqual([shot]);
    expect(loadDraftFiles(draftKey("reply.t1"))).toEqual([]);
    saveDraftFiles(key, []);
    expect(storage.has(`${key}.files`)).toBe(false);
  });

  it("adds an upload that finished after the box closed, once", () => {
    const key = draftKey("composer");
    saveDraftFiles(key, [shot]);
    addDraftFile(key, log);
    addDraftFile(key, log);
    expect(loadDraftFiles(key)).toEqual([shot, log]);
    clearDraftFiles(key);
    expect(loadDraftFiles(key)).toEqual([]);
  });

  it("ignores a broken saved list and bad entries", () => {
    const key = draftKey("composer");
    storage.set(`${key}.files`, "{not json");
    expect(loadDraftFiles(key)).toEqual([]);
    storage.set(`${key}.files`, JSON.stringify([shot, { id: "x" }, 3]));
    expect(loadDraftFiles(key)).toEqual([shot]);
  });

  it("is forgotten with the draft", () => {
    saveDraftFiles(draftKey("reply.t1"), [shot]);
    forgetDraft("reply.t1");
    expect(loadDraftFiles(draftKey("reply.t1"))).toEqual([]);
  });
});
