import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ErrorBoundary } from "@/components/error-boundary";
import { Markdown } from "@/components/markdown";
import { separateListsFromParagraphs } from "@/lib/markdown-lists";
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

describe("numbered lists that continue after a heading line", () => {
  it("renders `**Title**` followed by `4.` items as a list (CommonMark only lets `1.` interrupt a paragraph)", () => {
    const html = render(
      "1. first\n2. second\n\n**Player accounts**\n4. Where does someone choose?\n5. Role name?\n6. Sign-up fields?",
    );
    expect(html).toMatch(/<ol [^>]*start="4"/);
    expect(html).toMatch(/<li[^>]*>Where does someone choose\?<\/li>/);
    expect(html).toMatch(/<li[^>]*>Role name\?<\/li>/);
    expect(html).toContain("<strong");
    expect(html).not.toMatch(/Player accounts<\/strong>\s*4\./);
  });

  it("leaves lists, code fences, quotes and lines after a heading as they were", () => {
    expect(separateListsFromParagraphs("1. one\n2. two\n3. three")).toBe("1. one\n2. two\n3. three");
    expect(separateListsFromParagraphs("- a\n  more\n4. b")).toBe("- a\n  more\n4. b");
    expect(separateListsFromParagraphs("```\nfoo\n4. not a list\n```")).toBe("```\nfoo\n4. not a list\n```");
    expect(separateListsFromParagraphs("> quote\n> 4. x")).toBe("> quote\n> 4. x");
    expect(separateListsFromParagraphs("## Heading\n4. x")).toBe("## Heading\n4. x");
    expect(separateListsFromParagraphs("## Heading\nText\n4. x")).toBe("## Heading\nText\n\n4. x");
    expect(separateListsFromParagraphs("Since 2024\n1. starts at one")).toBe("Since 2024\n1. starts at one");
    expect(render("1. one\n2. two\n3. three")).not.toContain("<p");
  });
});
