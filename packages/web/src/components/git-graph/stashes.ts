import type { GraphCommit, StashEntry } from "@my-ai-slaves/shared";

/** "WIP on main:59bf2b5 Merge …" → "59bf2b5 Merge …", "On main: my message" → "my message" (as GitKraken lists them). */
export function stashLabel(st: StashEntry): string {
  return st.message.replace(/^(?:WIP on|On) [^:]*: /, "") || st.message;
}

/** A stash as a commit row, for the details pane. */
export function stashCommit(st: StashEntry): GraphCommit {
  return {
    hash: st.hash,
    parents: st.base ? [st.base] : [],
    author: st.author,
    email: st.email,
    avatar: st.avatar,
    date: st.date,
    subject: st.message,
    refs: [],
  };
}

/** A stash's row text, as GitKraken shows it: "WIP on main" for a plain `git stash`, else your message. */
export function stashRowLabel(st: StashEntry): string {
  return /^WIP on [^:]*:/.test(st.message) ? st.message.slice(0, st.message.indexOf(":")) : stashLabel(st);
}

/**
 * The graph's rows with the stashes drawn in (GitKraken's): each one where it was made, above the commit
 * it was made on and among the commits by date (newer ones above it). A stash whose commit isn't shown
 * (not loaded yet, or on a hidden branch) or that is hidden itself isn't drawn.
 */
export function withStashes(commits: GraphCommit[], stashes: StashEntry[], hidden: readonly string[] = []): GraphCommit[] {
  if (stashes.length === 0) return commits;
  const at = new Map(commits.map((c, i) => [c.hash, i]));
  const placed: { before: number; order: number; commit: GraphCommit }[] = [];
  stashes.forEach((st, order) => {
    const base = at.get(st.base);
    if (base === undefined || hidden.includes(st.hash)) return;
    const time = Date.parse(st.date);
    let before = base;
    for (let i = 0; i < base; i++) {
      if (Date.parse(commits[i]!.date) <= time) {
        before = i;
        break;
      }
    }
    placed.push({ before, order, commit: stashCommit(st) });
  });
  if (placed.length === 0) return commits;
  placed.sort((a, b) => a.before - b.before || a.order - b.order);
  const out: GraphCommit[] = [];
  let k = 0;
  commits.forEach((c, i) => {
    while (k < placed.length && placed[k]!.before === i) out.push(placed[k++]!.commit);
    out.push(c);
  });
  return out;
}
