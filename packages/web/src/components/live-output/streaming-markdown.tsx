import { Markdown } from "@/components/markdown";
import { streamingBlocks } from "./live-output.utils";

type StreamingMarkdownProps = { text: string };

/**
 * The reply being generated, split into blocks at blank lines (outside code fences). Finished blocks
 * are memoized, so each token re-parses only the last block, not the whole message so far.
 */
export function StreamingMarkdown({ text }: StreamingMarkdownProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {streamingBlocks(text).map((block, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: append-only
        <Markdown key={i}>{block}</Markdown>
      ))}
    </div>
  );
}
