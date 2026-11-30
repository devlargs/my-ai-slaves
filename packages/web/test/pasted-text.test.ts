import type { TaskView } from "@my-ai-slaves/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COLLAPSE_CHARS,
  COLLAPSE_LINES,
  addPaste,
  clearPastes,
  expandPastes,
  loadPastes,
  missingPastes,
  pasteMarker,
  shouldCollapse,
} from "@/lib/pasted-text";
import { setTasks } from "@/lib/store";
import { draftKey, fullText, readMessage, replyDraft, unsendableReason } from "@/pages/queue/drafts";
import { memoryStorage } from "./memory-storage";

const storage = memoryStorage();
// The in-memory copy outlives each test's storage: start every test from no pastes.
afterEach(() => {
  for (const key of ["draft.a", "d", draftKey("box"), draftKey(replyDraft("t1")), draftKey(replyDraft("t2"))]) clearPastes(key);
});

const LOG = Array.from({ length: 204 }, (_, i) => `line ${i + 1}`).join("\n");
const box = (value: string) => ({ current: { value } as HTMLTextAreaElement });

describe("pasted text", () => {
  it("collapses long pastes only", () => {
    expect(shouldCollapse("short")).toBe(false);
    expect(shouldCollapse("x\n".repeat(COLLAPSE_LINES - 1))).toBe(true);
    expect(shouldCollapse(Array(COLLAPSE_LINES - 1).fill("x").join("\r\n"))).toBe(false);
    expect(shouldCollapse("x".repeat(COLLAPSE_CHARS))).toBe(true);
  });

  it("counts lines in the marker", () => {
    expect(pasteMarker(1, "one")).toBe("[Pasted text #1 +1 line]");
    expect(pasteMarker(2, "a\r\nb\nc")).toBe("[Pasted text #2 +3 lines]");
  });

  it("keeps pastes per draft and expands their markers back", () => {
    const a = addPaste("draft.a", "first\nsecond");
    const b = addPaste("draft.a", "third");
    expect([a, b]).toEqual(["[Pasted text #1 +2 lines]", "[Pasted text #2 +1 line]"]);
    expect(loadPastes("draft.b")).toEqual({});
    const pastes = loadPastes("draft.a");
    expect(expandPastes(`before ${a} middle ${b} after`, pastes)).toBe("before first\nsecond middle third after");
    // Unknown markers and plain text stay as they are.
    expect(expandPastes("[Pasted text #9 +1 line] and text", pastes)).toBe("[Pasted text #9 +1 line] and text");
    expect(expandPastes("no markers", pastes)).toBe("no markers");
    clearPastes("draft.a");
    expect(loadPastes("draft.a")).toEqual({});
  });

  it("numbers after the highest id kept and ignores broken storage", () => {
    storage.set("d.pasted", JSON.stringify({ 4: "x" }));
    expect(addPaste("d", "y")).toBe("[Pasted text #5 +1 line]");
    storage.set("e.pasted", "{broken");
    expect(loadPastes("e")).toEqual({});
  });

  it("text with a $ pattern is put back as is", () => {
    const m = addPaste("d", "cost $& and $1");
    expect(expandPastes(m, loadPastes("d"))).toBe("cost $& and $1");
  });

  // Issue #63: the box going empty used to drop the pastes, so the marker could come back (cut + paste
  // back, delete + undo) and be sent as the literal "[Pasted text #1 …]".
  it("cut and paste back (or delete and undo) still sends the full pasted text", () => {
    const marker = addPaste(draftKey("box"), LOG);
    expect(marker).toBe("[Pasted text #1 +204 lines]");
    // Select all + cut: the box is empty for a moment; nothing about the paste is dropped.
    expect(fullText("", "box")).toBe("");
    const message = `please fix this:\n${marker}`;
    expect(readMessage(box(message), "box")).toBe(`please fix this:\n${LOG}`);
    expect(unsendableReason(box(message), "box")).toBeNull();
  });

  it("keeps the paste in memory when localStorage can't be written", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {},
    });
    const marker = addPaste(draftKey("box"), LOG);
    expect(readMessage(box(marker), "box")).toBe(LOG);
    expect(unsendableReason(box(marker), "box")).toBeNull();
  });

  it("never sends a marker whose text is gone", () => {
    const marker = addPaste(draftKey("box"), LOG);
    clearPastes(draftKey("box"));
    expect(missingPastes(`see ${marker}`, loadPastes(draftKey("box")))).toEqual([marker]);
    expect(unsendableReason(box(`see ${marker}`), "box")).toContain(marker);
    expect(unsendableReason(box("no markers here"), "box")).toBeNull();
  });

  it("drops a task's reply draft and pastes once it leaves the queue", () => {
    const task = (id: string) => ({ id }) as TaskView;
    setTasks([task("t1"), task("t2")]);
    storage.set(draftKey(replyDraft("t1")), "unsent");
    addPaste(draftKey(replyDraft("t1")), LOG);
    addPaste(draftKey(replyDraft("t2")), "kept");
    setTasks([task("t2")]);
    expect(storage.has(draftKey(replyDraft("t1")))).toBe(false);
    expect(loadPastes(draftKey(replyDraft("t1")))).toEqual({});
    expect(loadPastes(draftKey(replyDraft("t2")))).toEqual({ 1: "kept" });
    setTasks([]);
  });
});
