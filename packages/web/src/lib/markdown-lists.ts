/*
 * CommonMark only lets an ordered list interrupt a paragraph when it starts at 1, so a reply like
 *
 *   **Player accounts**
 *   4. Where does someone choose…
 *
 * renders "4. …" as more text of the bold line's paragraph. Agents write lists that continue their
 * numbering under a bold label all the time, so a blank line is put before such an item. Only
 * paragraph text gets one: lines inside a code fence, a list, a quote or a table are left as written.
 */
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const ORDERED_ITEM = /^ {0,3}(\d{1,9})[.)][ \t]+\S/;
const ANY_ITEM = /^\s*([-+*]|\d{1,9}[.)])([ \t]|$)/;

export function separateListsFromParagraphs(text: string): string {
  if (!/\n {0,3}\d{1,9}[.)]/.test(text)) return text;
  const lines = text.split("\n");
  const out: string[] = [];
  let fence = "";
  // The current block (since the last blank line) is plain paragraph text a list item can interrupt.
  let paragraph = false;
  let blockStart = true;
  for (const line of lines) {
    if (fence) {
      if (line.trimStart().startsWith(fence)) {
        fence = "";
        blockStart = true;
      }
      out.push(line);
      continue;
    }
    const open = FENCE.exec(line);
    if (open) {
      fence = (open[1] as string).slice(0, 3);
      paragraph = false;
      blockStart = false;
      out.push(line);
      continue;
    }
    if (line.trim() === "" || /^ {0,3}#{1,6}([ \t]|$)/.test(line)) {
      // A blank line or an ATX heading ends the block; the next line starts a new one.
      paragraph = false;
      blockStart = true;
      out.push(line);
      continue;
    }
    const item = ORDERED_ITEM.exec(line);
    if (item && paragraph && Number(item[1]) !== 1) {
      out.push("");
      paragraph = false;
    } else if (blockStart) {
      // The first line of a block decides what the block is.
      paragraph = !ANY_ITEM.test(line) && !/^\s/.test(line) && !/^[>|]/.test(line);
    }
    blockStart = false;
    out.push(line);
  }
  return out.join("\n");
}
