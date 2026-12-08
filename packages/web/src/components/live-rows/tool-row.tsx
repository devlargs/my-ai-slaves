import { CheckIcon, ChevronRightIcon, LoaderIcon, SparklesIcon, WrenchIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { Linkified } from "@/components/linkified";
import { cn } from "@/lib/utils";
import type { ToolItem } from "./live-rows.types";
import { toolRowParts } from "./live-rows.utils";

type ToolRowProps = { item: ToolItem; full: boolean; running: boolean };

/**
 * One tool call. Compact: a line each (command and error cut to fit); a click opens that one call.
 * Full view (or opened): the whole input, wrapped, and the tool's output below it.
 */
export function ToolRow({ item, full, running }: ToolRowProps) {
  const [opened, setOpened] = useState(false);
  const { input, output, more, skill } = toolRowParts(item);
  const open = full || opened;
  const head = (
    <>
      {item.ok === null ? (
        // Unfinished on a task that isn't running (cut off): a still icon, never a spinner.
        <LoaderIcon className={cn("mt-0.5 size-3 shrink-0 text-muted-foreground", running && "animate-spin")} />
      ) : item.ok ? (
        <CheckIcon className="mt-0.5 size-3 shrink-0 text-success-ink" />
      ) : (
        <XIcon className="mt-0.5 size-3 shrink-0 text-danger-ink" />
      )}
      {skill ? (
        <SparklesIcon className="mt-0.5 size-3 shrink-0 text-signal-ink" />
      ) : (
        <WrenchIcon className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
      )}
      <span className="shrink-0 font-medium text-ink">{item.tool}</span>
      {open ? (
        <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-muted-foreground [overflow-wrap:anywhere]">
          {/* Links can't sit inside the row's toggle button: shown plain there. */}
          {!full && more ? input : <Linkified text={input} />}
        </span>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate text-muted-foreground" title={item.summary}>
            {item.summary}
          </span>
          {item.result && item.ok === false && (
            <span className="max-w-[40%] truncate text-danger-ink" title={item.result}>
              {item.result}
            </span>
          )}
        </>
      )}
      {!full && more && (
        <ChevronRightIcon
          className={cn("mt-0.5 size-3 shrink-0 text-muted-foreground transition-transform", opened && "rotate-90")}
        />
      )}
    </>
  );
  const rowClass = cn(
    "flex w-full items-start gap-2 px-2.5 py-1.5 text-left font-mono text-[11px] text-ink-2",
    !full && more && "cursor-pointer hover:bg-paper-3",
  );
  return (
    <div className={cn("overflow-hidden rounded-md", skill ? "bg-signal-soft" : "bg-paper-2")}>
      {!full && more ? (
        <button type="button" className={rowClass} aria-expanded={opened} onClick={() => setOpened((o) => !o)}>
          {head}
        </button>
      ) : (
        <div className={rowClass}>{head}</div>
      )}
      {open && output && (
        <pre
          className={cn(
            "scroll-quiet max-h-80 overflow-auto border-t border-rule px-2.5 py-1.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]",
            item.ok === false ? "text-danger-ink" : "text-muted-foreground",
          )}
        >
          <Linkified text={output} />
        </pre>
      )}
    </div>
  );
}
