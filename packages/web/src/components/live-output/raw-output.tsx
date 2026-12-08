import type { LiveState } from "@/lib/store";
import { RAW_WINDOW } from "./live-output.types";
import { RawRow } from "./raw-row";
import { ShowEarlier } from "./show-earlier";

type RawOutputProps = {
  lines: LiveState["raw"];
  /** The sequence number of the first line the store still keeps. */
  start: number;
  hidden: number;
  onMore: (step: number) => void;
};

/** The CLI's raw lines, as they came. */
export function RawOutput({ lines, start, hidden, onMore }: RawOutputProps) {
  return (
    <pre className="flex min-h-full flex-col bg-paper-2 px-3 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all text-ink-2">
      <ShowEarlier hidden={hidden} step={RAW_WINDOW * 2} onMore={onMore} />
      {lines.map((r, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the line's sequence number, kept through the cap
        <RawRow key={start + hidden + i} line={r} />
      ))}
    </pre>
  );
}
