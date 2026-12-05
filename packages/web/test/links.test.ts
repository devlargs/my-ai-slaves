import { describe, expect, it } from "vitest";
import { splitLinks } from "../src/lib/links";

describe("splitLinks", () => {
  it("returns plain text as one part", () => {
    expect(splitLinks("no links here")).toEqual([{ text: "no links here" }]);
  });

  it("finds http(s) and www links", () => {
    expect(splitLinks("see https://example.com/a?b=1 and www.example.org")).toEqual([
      { text: "see " },
      { text: "https://example.com/a?b=1", href: "https://example.com/a?b=1" },
      { text: " and " },
      { text: "www.example.org", href: "https://www.example.org" },
    ]);
  });

  it("leaves sentence punctuation and wrapping brackets outside the link", () => {
    expect(splitLinks("(see https://example.com/x).")).toEqual([
      { text: "(see " },
      { text: "https://example.com/x", href: "https://example.com/x" },
      { text: ")." },
    ]);
    expect(splitLinks('"https://a.dev/b",')[1]).toEqual({ text: "https://a.dev/b", href: "https://a.dev/b" });
  });

  it("keeps a closing bracket that belongs to the link", () => {
    const url = "https://en.wikipedia.org/wiki/Foo_(bar)";
    expect(splitLinks(`${url}.`)).toEqual([{ text: url, href: url }, { text: "." }]);
    expect(splitLinks(`(docs: ${url})`)[1]).toEqual({ text: url, href: url });
  });

  it("ignores a bare scheme and other schemes", () => {
    expect(splitLinks("https:// and javascript:alert(1) file:///etc")).toEqual([
      { text: "https:// and javascript:alert(1) file:///etc" },
    ]);
  });

  it("handles links at the start, end and over several lines", () => {
    expect(splitLinks("http://a.io\nnext http://b.io")).toEqual([
      { text: "http://a.io", href: "http://a.io" },
      { text: "\nnext " },
      { text: "http://b.io", href: "http://b.io" },
    ]);
  });
});
