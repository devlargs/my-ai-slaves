import type { GraphCommit } from "@my-ai-slaves/shared";
import { initial } from "@/components/git-graph/initials";
import { DOT, ROW } from "@/components/git-graph/layout";
import { avatarUrl } from "@/components/git-graph/rows.utils";
import { useAvatar } from "@/lib/avatar-cache";

export interface CommitAvatarProps {
  commit: GraphCommit;
  cx: number;
  color: string;
  avatars: boolean;
  /** The checked-out commit: gets a coral halo around its mark. */
  head?: boolean;
}

/**
 * The commit's mark on its lane: the author's initials in a ring of the lane's colour, with their picture
 * over it when avatars are on (the initial shows while it loads or when there is none). Merges get a dashed ring.
 */
export function CommitAvatar({ commit, cx, color, avatars, head = false }: CommitAvatarProps) {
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
