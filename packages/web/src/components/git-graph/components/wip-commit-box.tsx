import type { WorkingChanges } from "@my-ai-slaves/shared";
import { ChevronDownIcon, ChevronRightIcon, Loader2Icon, SparklesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CommitMessageFields } from "@/components/git-graph/components/commit-message-fields";
import { WipCommitButtons } from "@/components/git-graph/components/wip-commit-buttons";
import { canComposeCommits } from "@/components/git-graph/compose-commits";
import type { WipPanelState } from "@/components/git-graph/use-wip-panel";

export interface WipCommitBoxProps {
  state: WipPanelState;
  headCommit: string | null;
  changes: WorkingChanges | null;
  busy: boolean;
  onAbortMerge: () => void;
}

/** The WIP panel's foot: Amend, the message, commit options, Compose commits with AI, and Commit. */
export function WipCommitBox({ state: s, headCommit, changes, busy, onAbortMerge }: WipCommitBoxProps) {
  return (
    <div className="flex shrink-0 flex-col gap-2 border-t border-rule p-3">
      {!s.merge && (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-ink-2">
          <input type="checkbox" className="accent-signal" checked={s.amend} disabled={!headCommit} onChange={(e) => s.toggleAmend(e.target.checked)} />
          Amend previous commit
        </label>
      )}
      <CommitMessageFields
        summary={s.summary}
        onSummary={s.setSummary}
        description={s.description}
        onDescription={s.setDescription}
        onSubmit={() => void s.commit()}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={s.toggleOptions}
          className="flex w-fit cursor-pointer items-center gap-1 text-xs whitespace-nowrap text-muted-foreground hover:text-ink"
        >
          {s.options ? <ChevronDownIcon className="size-3.5" /> : <ChevronRightIcon className="size-3.5" />}
          Commit options
        </button>
        <Button
          size="sm"
          variant="outline"
          className="h-6 px-2 text-[11px] whitespace-nowrap"
          disabled={s.composing || !canComposeCommits(changes, busy)}
          title={s.staged === 0 ? "Stage the changes to compose first" : "Let the AI split the staged changes into commits, in the background"}
          onClick={s.compose}
        >
          {s.composing ? <Loader2Icon className="animate-spin" /> : <SparklesIcon className="text-signal-ink" />}
          Compose commits with AI
        </Button>
      </div>
      {s.options && (
        <label className="flex w-fit cursor-pointer items-center gap-2 pl-4 text-xs text-ink-2">
          <input type="checkbox" className="accent-signal" checked={s.noVerify} onChange={(e) => s.setNoVerify(e.target.checked)} />
          Skip Git hooks (--no-verify)
        </label>
      )}
      <WipCommitButtons
        merging={!!s.merge}
        busy={busy}
        canCommit={s.canCommit}
        conflicts={s.conflicts}
        staged={s.staged}
        amend={s.amend}
        onCommit={() => void s.commit()}
        onAbortMerge={onAbortMerge}
      />
    </div>
  );
}
