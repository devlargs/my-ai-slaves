import type { GraphCommit, WipSummary } from "@my-ai-slaves/shared";
import { CheckIcon, CloudIcon, FileMinusIcon, FilePenIcon, FilePlusIcon, LaptopIcon, TagIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";
import { useAvatar } from "@/lib/avatar-cache";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ROW, DOT } from "./layout";
import type { RefGroup } from "./view-state";

import { initial } from "./initials";

export { initial };
/**
 * The author's GitHub picture, else Gravatar (by SHA-256 email hash), fetched through this app's server so
 * the browser never contacts a third party. Only used when Settings → "Show author avatars" is on.
 */
export const avatarUrl = (hash: string, size: number) => `/api/avatars/${hash}?s=${size}`;

/**
 * An author's picture over their initials (details panel): drawn only once the page has it loaded (see
 * lib/avatar-cache), so a picture seen before shows at once and a missing one never flashes.
 */
export function AvatarImg({ hash, size, alt = "" }: { hash: string | null; size: number; alt?: string }) {
  const src = useAvatar(hash ? avatarUrl(hash, size) : null);
  return src ? <img src={src} alt={alt} className="absolute inset-0 size-full" /> : null;
}

/**
 * The commit's mark on its lane: the author's initials in a ring of the lane's colour, with their picture
 * over it when avatars are on (the initial shows while it loads or when there is none). Merges get a dashed ring.
 */
export function CommitAvatar({
  commit,
  cx,
  color,
  avatars,
  head = false,
}: {
  commit: GraphCommit;
  cx: number;
  color: string;
  avatars: boolean;
  /** The checked-out commit: gets a coral halo around its mark. */
  head?: boolean;
}) {
  const cy = ROW / 2;
  const r = DOT - 1;
  const clip = `avatar-${commit.hash}`;
  // Cached by the page: a picture loaded before is drawn in the mark's first frame, with no new request.
  const picture = useAvatar(avatars && commit.avatar ? avatarUrl(commit.avatar, 48) : null);
  return (
    <g>
      {head && <circle cx={cx} cy={cy} r={r + 2} fill="none" stroke="var(--color-signal)" strokeWidth={1.5} />}
      <clipPath id={clip}>
        <circle cx={cx} cy={cy} r={r} />
      </clipPath>
      <circle cx={cx} cy={cy} r={r} fill="var(--color-surface)" />
      <text
        x={cx}
        y={cy}
        dy="0.35em"
        textAnchor="middle"
        fontSize={initial(commit.author).length > 1 ? 9 : 11}
        fontWeight={600}
        fill={color}
        style={{ userSelect: "none" }}
      >
        {initial(commit.author)}
      </text>
      {picture && (
        <image
          href={picture}
          x={cx - r}
          y={cy - r}
          width={r * 2}
          height={r * 2}
          clipPath={`url(#${clip})`}
          preserveAspectRatio="xMidYMid slice"
        >
          <title>{commit.author}</title>
        </image>
      )}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeDasharray={commit.parents.length > 1 ? "3 2" : undefined}
      />
    </g>
  );
}

/** A stash's mark on its lane (GitKraken's): a dashed box in the lane's colour with a box-archive glyph. */
export function StashMark({ cx, color }: { cx: number; color: string }) {
  const cy = ROW / 2;
  const h = DOT - 2;
  return (
    <g>
      <rect x={cx - h} y={cy - h} width={h * 2} height={h * 2} rx={2} fill="var(--color-surface)" stroke={color} strokeWidth={1.5} strokeDasharray="2 2" />
      <path
        d={`M${cx - 4.5} ${cy - 3.5}h9v2.5h-9zM${cx - 3.5} ${cy - 1}v4.5h7v-4.5M${cx - 1.5} ${cy + 1}h3`}
        fill="none"
        stroke={color}
        strokeWidth={1.2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </g>
  );
}

function RefPill({ group }: { group: RefGroup }) {
  const title =
    group.kind === "tag"
      ? `Tag ${group.name}`
      : group.kind === "detached"
        ? "Detached HEAD"
        : [group.head && "checked out", group.local && "local", ...group.remotes.map((r) => `on ${r}`)].filter(Boolean).join(" · ");
  if (group.kind === "tag") {
    // Tags: the name, then the tag icon, kept quiet (neutral outline, muted text) so the
    // checked-out branch's solid coral pill is what the eye lands on.
    return (
      <Badge
        variant="outline"
        className="min-w-0 max-w-full shrink gap-1 rounded-md bg-paper font-mono font-normal"
        title={`Tag ${group.name}`}
      >
        <span className="truncate">{group.name}</span>
        <TagIcon className="size-3 shrink-0 opacity-60" />
      </Badge>
    );
  }
  return (
    <Badge
      variant={group.head ? "signal" : "default"}
      className={cn(
        "min-w-0 max-w-full shrink gap-1 rounded-md font-mono",
        // The checked-out branch: solid coral, bold, so it can't be missed among the other labels.
        group.head && "bg-signal font-semibold text-on-signal shadow-sm ring-2 ring-signal/30",
      )}
      title={`${group.name}${title ? ` (${title})` : ""}`}
    >
      {group.head && <CheckIcon className="size-3 shrink-0" strokeWidth={3} />}
      <span className="truncate">{group.name}</span>
      {group.kind === "branch" && group.local && <LaptopIcon className="size-3 shrink-0 opacity-70" />}
      {group.remotes.length > 0 && <CloudIcon className="size-3 shrink-0 opacity-70" />}
    </Badge>
  );
}

/** The commit's branch and tag labels, joined to its avatar by a line in the lane's colour. */
export function RefCell({
  groups,
  color,
  onMenu,
  onCheckout,
}: {
  groups: RefGroup[];
  color: string;
  /** Right-click on a branch label. */
  onMenu?: (e: React.MouseEvent, group: RefGroup) => void;
  /** Double click on a branch label. */
  onCheckout?: (group: RefGroup) => void;
}) {
  const [first] = groups;
  if (!first) return null;
  // A tag gets its own pill next to the branch, rather than hiding behind "+n".
  const tag = first.kind === "tag" ? undefined : groups.find((g) => g.kind === "tag");
  const shown = tag ? [first, tag] : [first];
  const rest = groups.filter((g) => !shown.includes(g));
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1">
      {shown.map((g) => (
        <span
          key={`${g.kind}:${g.name}`}
          className="flex min-w-0 shrink"
          onContextMenu={g.kind === "branch" && onMenu ? (e) => onMenu(e, g) : undefined}
          onDoubleClick={g.kind === "branch" && onCheckout ? () => onCheckout(g) : undefined}
        >
          <RefPill group={g} />
        </span>
      ))}
      {rest.length > 0 && (
        <Badge variant="outline" className="shrink-0 rounded-md px-1.5" title={rest.map((g) => g.name).join("\n")}>
          +{rest.length}
        </Badge>
      )}
      <span className="h-px min-w-2 flex-1 opacity-70" style={{ background: color }} />
    </span>
  );
}

/** Inline "enter branch name" field on the checked-out commit's row. */
export function BranchNameInput({ onSubmit, onCancel, busy }: { onSubmit: (name: string) => void; onCancel: () => void; busy: boolean }) {
  const [name, setName] = useState("");
  return (
    <Input
      autoFocus
      value={name}
      disabled={busy}
      placeholder="enter branch name"
      onChange={(e) => setName(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && name.trim()) onSubmit(name.trim());
      }}
      onBlur={() => !name.trim() && !busy && onCancel()}
      className="h-6 rounded-md px-2 font-mono text-xs"
    />
  );
}

/** The WIP row's message: "// WIP" and how many files are modified, added and deleted. */
export function WipMessage({ summary }: { summary: WipSummary }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5 px-2">
      <span className="truncate text-muted-foreground italic">{summary.merging ? "// WIP (merging)" : "// WIP"}</span>
      {summary.conflicts > 0 && (
        <span className="flex items-center gap-0.5 text-warning-ink" title={`${summary.conflicts} conflicted`}>
          <TriangleAlertIcon className="size-3" />
          <span className="num">{summary.conflicts}</span>
        </span>
      )}
      {summary.modified > 0 && (
        <span className="flex items-center gap-0.5 text-warning-ink" title={`${summary.modified} modified`}>
          <FilePenIcon className="size-3" />
          <span className="num">{summary.modified}</span>
        </span>
      )}
      {summary.added > 0 && (
        <span className="flex items-center gap-0.5 text-success-ink" title={`${summary.added} added`}>
          <FilePlusIcon className="size-3" />
          <span className="num">{summary.added}</span>
        </span>
      )}
      {summary.deleted > 0 && (
        <span className="flex items-center gap-0.5 text-danger-ink" title={`${summary.deleted} deleted`}>
          <FileMinusIcon className="size-3" />
          <span className="num">{summary.deleted}</span>
        </span>
      )}
    </span>
  );
}
