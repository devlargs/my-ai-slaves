import { useGitGraphContext } from "@/components/git-graph/git-graph-context";
import type { GraphRow } from "@/components/git-graph/git-graph.types";
import { groupCheckoutRef, groupMenuTarget, stashTitle } from "@/components/git-graph/git-graph.utils";
import { DOT, edgePath, ROW, WIP, x } from "@/components/git-graph/layout";
import { CommitAvatar, RefCell, StashMark, WipMessage } from "@/components/git-graph/rows";
import { stashRowLabel } from "@/components/git-graph/stashes";
import { groupRefs } from "@/components/git-graph/view-state";
import { cn, formatTime } from "@/lib/utils";

export interface CommitRowProps {
  row: GraphRow;
  /** The row's number in the graph (it's drawn at `i * ROW`). */
  i: number;
}

/** One line of the graph: its branch labels, its lanes and dot, the message, author, date and hash. */
export function CommitRow({ row, i }: CommitRowProps) {
  const { graph, selected, stashByHash, remoteRefs, dividers, cols, graphWidth, avatars, toggleRow, openMenu, openStashMenu, checkout } =
    useGitGraphContext();
  const c = row.commit;
  const isSelected = c.hash === selected;
  const isWip = c.hash === WIP;
  const stash = stashByHash.get(c.hash);
  const groups = c.refs.length ? groupRefs(c.refs, remoteRefs) : [];
  const isHead = groups.some((g) => g.head);
  const divider = dividers[i];
  const cx = x(row.lane);
  const dateTitle = isWip ? undefined : new Date(c.date).toLocaleString();
  return (
    <button
      type="button"
      onClick={() => toggleRow(c.hash, !!stash)}
      onContextMenu={isWip ? undefined : stash ? (e) => openStashMenu(e, stash) : (e) => openMenu(e, { commit: c.hash, local: null, remotes: [] })}
      className={cn(
        "absolute inset-x-0 flex cursor-pointer items-center text-left text-xs hover:bg-paper-2",
        // The checked-out commit: a coral edge and a faint coral wash across the row.
        isHead && "bg-signal/5 shadow-[inset_3px_0_0_var(--color-signal)]",
        isSelected && "bg-signal-soft hover:bg-signal-soft",
      )}
      style={{ top: i * ROW, height: ROW }}
    >
      {divider && (
        <>
          {i > 0 && <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-rule" />}
          <span className="pointer-events-none absolute top-0 right-1 z-[1] rounded-b bg-paper-2 px-1.5 text-[10px] leading-[14px] text-muted-foreground">
            {divider}
          </span>
        </>
      )}
      <span className="flex shrink-0 items-center overflow-hidden pl-2 max-lg:max-w-24" style={{ width: cols.ref }}>
        <RefCell
          groups={groups}
          color={row.color}
          onMenu={(e, g) => openMenu(e, groupMenuTarget(c.hash, g))}
          onCheckout={(g) => {
            const ref = groupCheckoutRef(g);
            if (ref) void checkout(ref);
          }}
        />
      </span>
      <svg width={graphWidth} height={ROW} className="shrink-0 overflow-hidden" viewBox={`0 0 ${graphWidth} ${ROW}`} aria-hidden>
        {groups.length > 0 && <path d={`M0 ${ROW / 2}H${cx - DOT}`} stroke={row.color} strokeOpacity={0.7} strokeWidth={1} />}
        {row.edges.map((e, k) => (
          <path
            // biome-ignore lint/suspicious/noArrayIndexKey: a row's edges are rebuilt together and never reorder
            key={k}
            d={edgePath(e)}
            stroke={e.color}
            strokeWidth={2}
            strokeDasharray={e.dashed ? "2 3" : undefined}
            fill="none"
          />
        ))}
        {isWip ? (
          <circle cx={cx} cy={ROW / 2} r={DOT - 2} fill="var(--color-surface)" stroke={row.color} strokeWidth={2} strokeDasharray="3 2" />
        ) : stash ? (
          <StashMark cx={cx} color={row.color} />
        ) : (
          <CommitAvatar commit={c} cx={cx} color={row.color} avatars={avatars} head={isHead} />
        )}
      </svg>
      {isWip && graph?.wip ? (
        <WipMessage summary={graph.wip} />
      ) : stash ? (
        <span className="min-w-0 flex-1 truncate px-2 text-ink" title={stashTitle(stash)}>
          {stashRowLabel(stash)}
        </span>
      ) : (
        <span className={cn("min-w-0 flex-1 truncate px-2", c.parents.length > 1 ? "text-muted-foreground" : "text-ink", isHead && "font-semibold")}>
          {c.subject}
        </span>
      )}
      <span className="hidden shrink-0 truncate px-2 text-muted-foreground xl:block" style={{ width: cols.author }}>
        {c.author}
      </span>
      <span className="shrink-0 truncate px-2 text-muted-foreground max-lg:hidden" style={{ width: cols.date }} title={dateTitle}>
        {isWip ? "" : formatTime(c.date)}
      </span>
      <span className="hidden shrink-0 truncate px-2 font-mono text-[11px] text-muted-foreground 2xl:block" style={{ width: cols.hash }}>
        {isWip ? "" : c.hash.slice(0, 7)}
      </span>
    </button>
  );
}
