import { DOT, ROW } from "@/components/git-graph/layout";

export interface StashMarkProps {
  cx: number;
  color: string;
}

/** A stash's mark on its lane (GitKraken's): a dashed box in the lane's colour with a box-archive glyph. */
export function StashMark({ cx, color }: StashMarkProps) {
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
