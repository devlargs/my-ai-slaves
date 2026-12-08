import type { CommitFile, GitCommitRequest, WorkingChanges } from "@my-ai-slaves/shared";
import { Loader2Icon } from "lucide-react";
import { Linkified } from "@/components/linkified";
import { ViewToggle } from "@/components/git-graph/components/view-toggle";
import { WipCommitBox } from "@/components/git-graph/components/wip-commit-box";
import { WipFileSection } from "@/components/git-graph/components/wip-file-section";
import { WipMergeBanner } from "@/components/git-graph/components/wip-merge-banner";
import type { WipOpenFile, WipSection } from "@/components/git-graph/details.types";
import { shortHead } from "@/components/git-graph/git-graph.utils";
import { useWipPanel } from "@/components/git-graph/use-wip-panel";

export interface WipPanelProps {
  repoId: string;
  /** The checked-out commit: what "Amend previous commit" replaces. */
  headCommit: string | null;
  changes: WorkingChanges | null;
  error: string | null;
  busy: boolean;
  openFile: WipOpenFile | null;
  onOpenFile: (section: WipSection, path: string) => void;
  onStage: (files: CommitFile[] | null) => void;
  onUnstage: (files: CommitFile[] | null) => void;
  onCommit: (input: GitCommitRequest) => Promise<boolean>;
  onAbortMerge: () => void;
  /** Queue a task that splits the staged changes into commits (the button is enabled only when there's something staged). */
  onComposeCommits: () => Promise<void>;
}

/**
 * The WIP row's details, like GitKraken's: the checkout's unstaged and staged files (stage / unstage
 * one file or all of them), and a commit box that commits what's staged. Nothing changes until you click.
 * A merge that stopped on conflicts turns it into GitKraken's "Merge conflicts detected" panel: the
 * conflicted files (mark them resolved once fixed), the resolved ones, and Commit and Merge / Abort Merge.
 */
export function WipPanel(props: WipPanelProps) {
  const { headCommit, changes, error, busy, onAbortMerge } = props;
  const s = useWipPanel(props);
  const { total, conflicts, merge } = s;

  const section = (key: WipSection, label: string, files: CommitFile[]) => (
    <WipFileSection
      section={key}
      label={label}
      files={files}
      open={!s.closed.has(key)}
      onToggle={() => s.toggleSection(key)}
      view={s.view}
      busy={busy}
      openFile={props.openFile}
      onOpenFile={props.onOpenFile}
      onStage={props.onStage}
      onUnstage={props.onUnstage}
    />
  );

  return (
    <aside className="flex w-96 shrink-0 flex-col overflow-hidden rounded-lg border border-rule bg-surface text-sm">
      <div className="scroll-quiet flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        {merge && <WipMergeBanner merge={merge} head={changes?.head} conflicts={conflicts} />}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-2">
          <span className="label-mono text-muted-foreground">Work in progress</span>
          {changes && (
            <span>
              <span className="num font-medium text-ink">{total}</span> {total === 1 ? "file change" : "file changes"}
              {changes.head && (
                <>
                  {" "}
                  on <span className="font-mono text-signal-ink">{shortHead(changes.head)}</span>
                </>
              )}
            </span>
          )}
          {busy && <Loader2Icon className="size-3.5 animate-spin text-muted-foreground" />}
        </div>
        {error && (
          <p className="rounded-md bg-danger-soft px-2.5 py-1.5 text-xs whitespace-pre-wrap text-danger-ink">
            <Linkified text={error} />
          </p>
        )}
        {!changes ? (
          !error && (
            <div className="flex justify-center py-4 text-muted-foreground">
              <Loader2Icon className="size-4 animate-spin" />
            </div>
          )
        ) : (
          <>
            {total > 0 && <ViewToggle view={s.view} onView={s.setView} />}
            {total === 0 && <p className="text-xs text-muted-foreground">No uncommitted changes.</p>}
            {(merge || conflicts > 0) && section("conflicted", "Conflicted files", changes.conflicted)}
            {(!merge || changes.unstaged.length > 0) && section("unstaged", "Unstaged files", changes.unstaged)}
            {section("staged", merge ? "Resolved files" : "Staged files", changes.staged)}
          </>
        )}
      </div>
      <WipCommitBox state={s} headCommit={headCommit} changes={changes} busy={busy} onAbortMerge={onAbortMerge} />
    </aside>
  );
}
