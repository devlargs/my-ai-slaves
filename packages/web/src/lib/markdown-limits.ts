/*
 * Text that react-markdown can't parse safely: very long text, or text nested so deeply that the
 * parser runs out of stack (thousands of `>`, list levels, `*` or `[`) or takes seconds. Such text is
 * shown plain instead. Real replies are nowhere near these limits.
 */
export const MARKDOWN_MAX_LENGTH = 200_000;
export const MARKDOWN_MAX_NESTING = 64;
/** Runs of one emphasis / bracket character (`*****…`, `[[[[…`) longer than this are left plain. */
export const MARKDOWN_MAX_RUN = 1000;
/** Emphasis parsing slows down sharply with many `*` (20,000 `*a` take over a second). */
export const MARKDOWN_MAX_STARS = 10_000;

export function tooComplexForMarkdown(text: string): boolean {
  if (text.length > MARKDOWN_MAX_LENGTH) return true;
  let bracketDepth = 0;
  let runChar = "";
  let run = 0;
  let lineStart = true;
  let quoteDepth = 0;
  let indent = 0;
  let stars = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (c === "\n") {
      // A link can't span paragraphs: a blank line closes every open bracket.
      if (lineStart) bracketDepth = 0;
      lineStart = true;
      quoteDepth = 0;
      indent = 0;
      run = 0;
      continue;
    }
    if (lineStart) {
      // Block nesting: `> > >`, and list / indent levels (`- - -`, deep leading whitespace).
      if (c === ">") {
        if (++quoteDepth > MARKDOWN_MAX_NESTING) return true;
        continue;
      }
      if (c === " " || c === "\t") {
        indent += c === "\t" ? 4 : 1;
        if (indent > MARKDOWN_MAX_NESTING * 4) return true;
        continue;
      }
      if ((c === "-" || c === "+" || c === "*") && text[i + 1] === " ") {
        if (++quoteDepth > MARKDOWN_MAX_NESTING) return true;
        continue;
      }
      lineStart = false;
    }
    if (c === "[" || c === "(") {
      if (++bracketDepth > MARKDOWN_MAX_NESTING) return true;
    } else if ((c === "]" || c === ")") && bracketDepth > 0) bracketDepth--;
    if (c === "*" && ++stars > MARKDOWN_MAX_STARS) return true;
    if (c === "*" || c === "_" || c === "~" || c === "`" || c === "[" || c === "]") {
      run = c === runChar ? run + 1 : 1;
      runChar = c;
      if (run > MARKDOWN_MAX_RUN) return true;
    } else run = 0;
  }
  return false;
}
