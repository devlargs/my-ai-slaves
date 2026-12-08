import { TerminalIcon } from "lucide-react";
import { type ReactElement, useLayoutEffect } from "react";
import { Linkified } from "@/components/linkified";
import { clean } from "@/components/repo-scripts/repo-scripts.utils";
import { useStickToBottom } from "@/lib/stick-to-bottom";

export interface ScriptOutputProps {
  output: string;
}

/** The run's output; stays scrolled to the bottom unless you scroll up. */
export function ScriptOutput({ output }: ScriptOutputProps): ReactElement {
  const { ref, pin } = useStickToBottom<HTMLPreElement>();
  const text = clean(output);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when the output grows
  useLayoutEffect(() => pin(), [text]);
  return (
    <pre
      ref={ref}
      className="max-h-72 min-h-16 overflow-auto border-t border-rule bg-paper-2/60 px-3 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all text-ink-2"
    >
      {text ? (
        <Linkified text={text} />
      ) : (
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <TerminalIcon className="size-3" /> No output yet.
        </span>
      )}
    </pre>
  );
}
