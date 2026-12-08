import { Linkified } from "@/components/linkified";

interface TaskMessageProps {
  message: string;
}

/** The task's message, folded open under the tabs. */
export function TaskMessage({ message }: TaskMessageProps) {
  return (
    <details open className="group mx-4 mb-3 rounded-lg border border-rule bg-surface text-xs open:pb-3 lg:mx-6">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-muted-foreground transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
        <span className="label-mono">Task message</span>
        <span className="ml-auto text-[11px] group-open:hidden">Show</span>
        <span className="ml-auto hidden text-[11px] group-open:inline">Hide</span>
      </summary>
      <pre className="scroll-quiet mx-3 max-h-40 overflow-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-ink-2">
        <Linkified text={message} />
      </pre>
    </details>
  );
}
