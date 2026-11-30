import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ErrorBoundary } from "@/components/error-boundary";
import { Markdown } from "@/components/markdown";
import { MARKDOWN_MAX_LENGTH, MARKDOWN_MAX_NESTING, tooComplexForMarkdown } from "@/lib/markdown-limits";

const render = (text: string) => renderToString(createElement(Markdown, null, text));

describe("tooComplexForMarkdown", () => {
  it("lets ordinary replies through", () => {
    const reply = [
      "# Summary",
      "",
      "- **one** item with `code` and a [link](https://example.com)",
      "  - nested *item*",
      "",
      "> quoted > text",
      "",
      "| a | b |",
      "| - | - |",
      "| 1 | 2 |",
      "",
      "```ts",
      "const x = (a: number) => [a, (a * 2)];",
      "```",
    ].join("\n");
    expect(tooComplexForMarkdown(reply)).toBe(false);
    expect(tooComplexForMarkdown(`${">".repeat(MARKDOWN_MAX_NESTING)} hi`)).toBe(false);
    expect(tooComplexForMarkdown("word ".repeat(20_000))).toBe(false);
  });

  it("flags deep nesting, huge text and long delimiter runs", () => {
    expect(tooComplexForMarkdown(`${">".repeat(6000)} hi`)).toBe(true);
    expect(tooComplexForMarkdown(`${"> ".repeat(5000)}hi`)).toBe(true);
    expect(tooComplexForMarkdown(`${"- ".repeat(1000)}x`)).toBe(true);
    expect(tooComplexForMarkdown(Array.from({ length: 1000 }, (_, i) => `${"  ".repeat(i)}- x`).join("\n"))).toBe(true);
    expect(tooComplexForMarkdown(`${"[".repeat(20_000)}x${"](u)".repeat(20_000)}`)).toBe(true);
    expect(tooComplexForMarkdown("*".repeat(20_000))).toBe(true);
    expect(tooComplexForMarkdown("*a".repeat(20_000))).toBe(true);
    expect(tooComplexForMarkdown("a".repeat(MARKDOWN_MAX_LENGTH + 1))).toBe(true);
  });

  it("closes open brackets at a paragraph break", () => {
    const paragraphs = Array.from({ length: 200 }, () => "an unclosed ( paren").join("\n\n");
    expect(tooComplexForMarkdown(paragraphs)).toBe(false);
  });
});

describe("Markdown", () => {
  it("renders markdown", () => {
    const html = render("**bold** and `code`");
    expect(html).toContain("<strong");
    expect(html).toContain("<code");
  });

  it("renders 6,000 nested > as plain text instead of throwing", () => {
    const text = `${">".repeat(6000)} hi`;
    const html = render(text);
    expect(html).toContain("<pre");
    expect(html).toContain("&gt;&gt;&gt;");
    expect(html).not.toContain("<blockquote");
  });

  it("never emits an <img>, so no remote picture is loaded", () => {
    const html = render("look: ![a chart](https://example.com/x.png) and ![](https://example.com/y.png)");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("example.com");
    expect(html).toContain("[image: a chart]");
    expect(html).toContain("[image]");
  });
});

describe("ErrorBoundary", () => {
  it("shows the fallback after an error and clears it when resetKey changes", () => {
    const fallback = (e: Error) => `failed: ${e.message}`;
    const b = new ErrorBoundary({ children: "ok", fallback, resetKey: 1 });
    expect(b.render()).toBe("ok");
    b.state = ErrorBoundary.getDerivedStateFromError(new RangeError("Maximum call stack size exceeded"));
    expect(b.render()).toBe("failed: Maximum call stack size exceeded");
    let next: unknown;
    b.setState = (s) => {
      next = s;
    };
    b.componentDidUpdate({ children: "ok", fallback, resetKey: 1 });
    expect(next).toBeUndefined();
    Object.assign(b, { props: { children: "ok", fallback, resetKey: 2 } });
    b.componentDidUpdate({ children: "ok", fallback, resetKey: 1 });
    expect(next).toEqual({ error: null });
  });
});
