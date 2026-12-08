import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CommitBody } from "@/components/git-graph/commit-body";

const render = (body: string) => renderToString(createElement(CommitBody, { body }));

describe("CommitBody", () => {
  it("renders a Dependabot-style markdown body as a table with links", () => {
    const html = render(
      [
        "Bumps the npm-minor-and-patch group with 2 updates in the / directory:",
        "",
        "| Package | From | To |",
        "| --- | --- | --- |",
        "| [vite](https://github.com/vitejs/vite) | `8.3.8` | `8.4.1` |",
        "| [vitest](https://github.com/vitest-dev/vitest) | `5.1.1` | `5.1.2` |",
      ].join("\n"),
    );
    expect(html).toContain("<table");
    expect(html).toContain('href="https://github.com/vitejs/vite"');
    expect(html).toContain("<code");
    expect(html).not.toContain("| --- |");
  });

  it("keeps a plain body's paragraphs", () => {
    const html = render("First paragraph.\n\nSecond paragraph.");
    expect(html.match(/<p/g)?.length).toBe(2);
  });
});
