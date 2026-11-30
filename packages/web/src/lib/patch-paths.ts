/**
 * A `git diff` patch with its file names made exact, for react-diff-view's `parseDiff`, which reads
 * them as written: git C-quotes a name with unusual characters (`"a/caf\303\251.txt"`), appends a tab
 * to a `---` / `+++` name that contains a space, and leaves a space-containing `diff --git` header
 * unquoted (`diff --git a/my file.txt b/my file.txt`), which the parser splits at the first space.
 * Here every header name is unquoted and the tab dropped; a `diff --git` header is written back with
 * both names quoted, the one form the parser reads whole. Pure.
 */
export function normalizePatchPaths(patch: string): string {
  if (!/^(diff --git |--- |\+\+\+ |rename (from|to) |copy (from|to) )/m.test(patch)) return patch;
  return patch.replace(/^(diff --git |--- |\+\+\+ |rename from |rename to |copy from |copy to )(.*?)(\r?)$/gm, (_, head: string, rest: string, cr: string) => {
    if (head === "diff --git ") {
      const names = gitHeaderNames(rest);
      return names ? `diff --git "${names[0]}" "${names[1]}"${cr}` : `${head}${rest}${cr}`;
    }
    const name = rest.startsWith('"') ? (unquote(rest)?.value ?? rest) : rest.replace(/\t$/, "");
    return `${head}${name}${cr}`;
  });
}

/** `a/x b/y` (each part maybe C-quoted) → the two names with their `a/` / `b/` prefixes, or null. */
function gitHeaderNames(rest: string): [string, string] | null {
  if (rest.startsWith('"')) {
    const first = unquote(rest);
    if (!first) return null;
    const tail = rest.slice(first.length + 1);
    const second = tail.startsWith('"') ? unquote(tail)?.value : tail;
    return second ? [first.value, second] : null;
  }
  const quoted = rest.indexOf(' "');
  if (quoted > 0) {
    const second = unquote(rest.slice(quoted + 1))?.value;
    return second ? [rest.slice(0, quoted), second] : null;
  }
  // Unquoted: the same name twice unless renamed, so split where the two halves match.
  const half = (rest.length - 1) / 2;
  if (Number.isInteger(half) && rest[half] === " " && rest.slice(2, half) === rest.slice(half + 3)) {
    return [rest.slice(0, half), rest.slice(half + 1)];
  }
  const at = rest.indexOf(" b/");
  return at > 0 ? [rest.slice(0, at), rest.slice(at + 1)] : null;
}

const ESCAPES: Record<string, number> = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, "\\": 92 };

/** A C-quoted name at the start of `s` → its UTF-8 text and the quoted part's length, or null. */
function unquote(s: string): { value: string; length: number } | null {
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  for (let i = 1; i < s.length; i++) {
    const c = String.fromCodePoint(s.codePointAt(i)!);
    if (c === '"') return { value: new TextDecoder().decode(new Uint8Array(bytes)), length: i + 1 };
    if (c !== "\\") {
      bytes.push(...encoder.encode(c));
      i += c.length - 1;
      continue;
    }
    const next = s[++i];
    if (next === undefined) return null;
    if (/[0-7]/.test(next)) {
      bytes.push(Number.parseInt(s.slice(i, i + 3), 8));
      i += 2;
    } else bytes.push(ESCAPES[next] ?? next.charCodeAt(0));
  }
  return null;
}
