import type { ActivityEntry, HistoryItem, HistoryPage } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import {
  appendHistoryPage,
  firstPageSize,
  historyCacheKey,
  lastTaskMode,
  resumesSession,
} from "../src/pages/history/history.utils";

const item = (taskId: string): HistoryItem => ({ taskId }) as unknown as HistoryItem;
const entry = (data?: Record<string, unknown>): ActivityEntry =>
  ({ at: "", taskId: "t", repo: "r", account: null, event: "x", detail: "", data }) as unknown as ActivityEntry;

describe("firstPageSize", () => {
  it("asks for at least a page, rounded up to whole pages", () => {
    expect(firstPageSize(0)).toBe(50);
    expect(firstPageSize(50)).toBe(50);
    expect(firstPageSize(51)).toBe(100);
  });
});

describe("historyCacheKey", () => {
  it("keys a search apart from the plain list", () => {
    expect(historyCacheKey("")).toBe("history");
    expect(historyCacheKey("fix")).toBe("history?q=fix");
    expect(historyCacheKey("fix", ["b", "a"])).toBe("history?q=fix&repo=a&repo=b");
    expect(historyCacheKey("", ["a"])).toBe("history?repo=a");
  });
});

describe("appendHistoryPage", () => {
  it("appends new items, skips ones already shown and takes the new totals", () => {
    const prev: HistoryPage = { items: [item("a"), item("b")], total: 3, nextOffset: 2 };
    const page: HistoryPage = { items: [item("b"), item("c")], total: 4, nextOffset: null };
    const next = appendHistoryPage(prev, page);
    expect(next.items.map((h) => h.taskId)).toEqual(["a", "b", "c"]);
    expect(next.total).toBe(4);
    expect(next.nextOffset).toBeNull();
  });

  it("works with nothing loaded yet", () => {
    expect(appendHistoryPage(undefined, { items: [item("a")], total: 1, nextOffset: null }).items).toHaveLength(1);
  });
});

describe("resumesSession / lastTaskMode", () => {
  it("finds a recorded session", () => {
    expect(resumesSession(undefined)).toBe(false);
    expect(resumesSession([entry(), entry({ session: "s" })])).toBe(true);
  });

  it("takes the last recorded known mode, auto otherwise", () => {
    expect(lastTaskMode(undefined)).toBe("auto");
    expect(lastTaskMode([entry({ mode: "plan" }), entry({ mode: 3 })])).toBe("plan");
    expect(lastTaskMode([entry({ mode: "bogus" })])).toBe("auto");
  });
});
