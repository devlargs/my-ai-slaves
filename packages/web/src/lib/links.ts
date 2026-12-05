/*
 * Finds web links in plain text so they can be shown clickable. Only http(s) and www. links are
 * matched; trailing punctuation that usually ends a sentence (".", ",", ")" without a matching "(",
 * quotes) stays outside the link.
 */

export type TextPart = { text: string; href?: string };

const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;
const TRAILING = ".,;:!?'\"”’)]}>*_~";
const PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

function count(text: string, ch: string): number {
  return text.split(ch).length - 1;
}

/** Trims sentence punctuation off a matched link, keeping a ")" that closes a "(" inside it. */
function trimLink(raw: string): string {
  let link = raw;
  while (link.length > 0) {
    const last = link.slice(-1);
    if (!TRAILING.includes(last)) break;
    const open = PAIRS[last];
    if (open && count(link, open) >= count(link, last)) break;
    link = link.slice(0, -1);
  }
  return link;
}

/** Splits text into plain parts and link parts (each link with the URL it opens). */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    const start = m.index ?? 0;
    const link = trimLink(m[0]);
    // "www." alone, or a scheme with nothing after it, isn't a link.
    if (/^(?:https?:\/\/|www\.)$/i.test(link)) continue;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: link, href: /^www\./i.test(link) ? `https://${link}` : link });
    last = start + link.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
