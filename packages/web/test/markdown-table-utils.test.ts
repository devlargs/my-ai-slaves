import { describe, expect, it } from "vitest";
import { cellHeadings, nodeText, type TableTreeNode } from "../src/components/markdown-table.utils";

const text = (value: string): TableTreeNode => ({ type: "text", value });
const el = (tagName: string, children: TableTreeNode[]): TableTreeNode => ({ type: "element", tagName, children });

function table(head: string[], rows: string[][]): TableTreeNode {
  return el("table", [
    el("thead", [el("tr", head.map((h) => el("th", [text(h)])))]),
    el(
      "tbody",
      rows.map((r) => el("tr", r.map((c) => el("td", [text(c)])))),
    ),
  ]);
}

/** Every body cell of a table, row by row, in document order. */
function bodyCells(t: TableTreeNode): TableTreeNode[] {
  const body = (t.children ?? []).find((c) => c.tagName === "tbody");
  return (body?.children ?? []).flatMap((row) => (row.children ?? []).filter((c) => c.tagName === "td"));
}

function headerCells(t: TableTreeNode): TableTreeNode[] {
  const head = (t.children ?? []).find((c) => c.tagName === "thead");
  return (head?.children ?? []).flatMap((row) => (row.children ?? []).filter((c) => c.tagName === "th"));
}

describe("cellHeadings", () => {
  it("maps each body cell to the heading of its column", () => {
    const t = table(["File", "Line", "Timeout"], [["spawn.ts", "99", "none"]]);
    const map = cellHeadings(t);
    expect(bodyCells(t).map((c) => map.get(c))).toEqual(["File", "Line", "Timeout"]);
  });

  it("does not map header cells", () => {
    const t = table(["A"], [["1"]]);
    const map = cellHeadings(t);
    expect(headerCells(t).map((c) => map.has(c))).toEqual([false]);
  });

  it("gives a ragged row's extra cell an empty heading", () => {
    const t = table(["A", "B"], [["1", "2", "3"]]);
    const map = cellHeadings(t);
    expect(bodyCells(t).map((c) => map.get(c))).toEqual(["A", "B", ""]);
  });

  it("reads a heading that has inline markup as its plain text", () => {
    const head = el("th", [el("strong", [text("How it")]), text(" failed")]);
    const t = el("table", [el("thead", [el("tr", [head])]), el("tbody", [el("tr", [el("td", [text("x")])])])]);
    const map = cellHeadings(t);
    expect(bodyCells(t).map((c) => map.get(c))).toEqual(["How it failed"]);
  });

  it("returns an empty map for a table with no body rows", () => {
    expect(cellHeadings(table(["A", "B"], [])).size).toBe(0);
  });
});

describe("nodeText", () => {
  it("joins nested text and trims it", () => {
    expect(nodeText(el("td", [text("  a "), el("code", [text("b")])]))).toBe("a b");
  });
});
