import type { Attachment } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import type { PendingFile } from "@/components/attachments/attachments.types";
import {
  attachmentImages,
  attachmentUrl,
  formatBytes,
  readyAttachments,
  readyFile,
  sameFiles,
  stepIndex,
  trayImages,
  uploadError,
} from "@/components/attachments/attachments.utils";

const file = (id: string, mime = "image/png"): Attachment => ({ id, name: `${id}.png`, size: 10, mime }) as Attachment;
const pending = (key: string, fields: Partial<PendingFile> = {}): PendingFile => ({
  key,
  name: key,
  size: 1,
  previewUrl: null,
  status: "uploading",
  attachment: null,
  error: null,
  ...fields,
});

describe("attachments utils", () => {
  it("formats sizes in B, KB, MB and GB", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1.5 * 1024 * 1024)).toBe("1.5 MB");
    expect(formatBytes(2 * 1024 ** 3)).toBe("2.0 GB");
  });

  it("shows a saved file as ready, previewing only images", () => {
    expect(readyFile(file("a"))).toEqual({
      key: "a-a",
      name: "a.png",
      size: 10,
      previewUrl: attachmentUrl("a"),
      status: "ready",
      attachment: file("a"),
      error: null,
    });
    expect(readyFile(file("b", "application/pdf")).previewUrl).toBeNull();
  });

  it("keeps only uploaded files", () => {
    const done = pending("x", { status: "ready", attachment: file("x") });
    expect(readyAttachments([pending("u"), done, pending("e", { status: "error" })])).toEqual([file("x")]);
  });

  it("lists the images for the viewer", () => {
    expect(trayImages([pending("p", { previewUrl: "blob:1" }), pending("q")])).toEqual([{ key: "p", src: "blob:1", name: "p", size: 1 }]);
    expect(attachmentImages([file("a"), file("b", "text/plain")])).toEqual([{ key: "a", src: "/api/attachments/a", name: "a.png", size: 10 }]);
  });

  it("steps through images, wrapping around", () => {
    expect(stepIndex(2, 1, 3)).toBe(0);
    expect(stepIndex(0, -1, 3)).toBe(2);
  });

  it("compares the tray with a prompt's saved files in order", () => {
    const tray = { files: [readyFile(file("a")), readyFile(file("b"))] };
    expect(sameFiles(tray, [file("a"), file("b")])).toBe(true);
    expect(sameFiles(tray, [file("b"), file("a")])).toBe(false);
    expect(sameFiles(tray, [file("a")])).toBe(false);
  });

  it("names an upload error", () => {
    expect(uploadError(new Error("too big"))).toBe("too big");
    expect(uploadError("nope")).toBe("nope");
  });
});
