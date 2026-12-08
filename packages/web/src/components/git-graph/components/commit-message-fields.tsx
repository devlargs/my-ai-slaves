import type { KeyboardEvent } from "react";
import { SUMMARY_LIMIT } from "@/components/git-graph/details.types";
import { singleLine } from "@/components/git-graph/details.utils";
import { cn } from "@/lib/utils";

export interface CommitMessageFieldsProps {
  summary: string;
  onSummary: (summary: string) => void;
  description: string;
  onDescription: (description: string) => void;
  /** ⌘/Ctrl + Enter in either field. */
  onSubmit: () => void;
}

/** The commit summary (with its characters-left counter) and description. */
export function CommitMessageFields({ summary, onSummary, description, onDescription, onSubmit }: CommitMessageFieldsProps) {
  const left = SUMMARY_LIMIT - summary.length;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSubmit();
  };
  return (
    <div className="flex flex-col rounded-md border border-rule bg-paper focus-within:border-signal">
      <div className="flex items-center gap-2 px-3">
        <input
          value={summary}
          onChange={(e) => onSummary(singleLine(e.target.value))}
          onKeyDown={onKeyDown}
          placeholder="Commit summary"
          aria-label="Commit summary"
          className="min-w-0 flex-1 bg-transparent py-2 text-sm text-ink outline-none placeholder:text-muted-foreground"
        />
        <span className={cn("num text-xs", left < 0 ? "text-danger-ink" : "text-muted-foreground")}>{left}</span>
      </div>
      <textarea
        value={description}
        onChange={(e) => onDescription(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Description"
        aria-label="Commit description"
        rows={4}
        className="scroll-quiet min-h-16 resize-y bg-transparent px-3 pb-2 text-xs leading-relaxed text-ink outline-none placeholder:text-muted-foreground"
      />
    </div>
  );
}
