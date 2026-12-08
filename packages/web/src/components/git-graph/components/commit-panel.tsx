import type { CommitDetail, GraphCommit } from "@my-ai-slaves/shared";
import { CheckIcon, CopyIcon, Loader2Icon } from "lucide-react";
import { AvatarImg } from "@/components/git-graph/components/avatar-img";
import { CommitPeople } from "@/components/git-graph/components/commit-people";
import { CommitBody } from "@/components/git-graph/commit-body";
import { CommitFiles } from "@/components/git-graph/files";
import { initial } from "@/components/git-graph/initials";
import { useCopied } from "@/components/git-graph/use-copied";

export interface CommitPanelProps {
  commit: GraphCommit;
  kind?: string;
  /** Settings → "Show author avatars". */
  avatars: boolean;
  detail: CommitDetail | null;
  error: string | null;
  openFile: string | null;
  onOpenFile: (path: string) => void;
  onJump: (hash: string) => void;
}

export function CommitPanel({ commit, kind = "Commit", detail, error, openFile, onOpenFile, onJump, avatars }: CommitPanelProps) {
  const { copied, copy } = useCopied(commit.hash);
  return (
    <aside className="scroll-quiet flex w-80 shrink-0 flex-col gap-3 overflow-y-auto rounded-lg border border-rule bg-surface p-3 text-sm">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="label-mono">{kind}</span>
        <button
          type="button"
          className="flex cursor-pointer items-center gap-1 font-mono text-ink-2 hover:text-ink"
          title={`Copy ${commit.hash}`}
          onClick={() => copy(commit.hash)}
        >
          {commit.hash.slice(0, 7)}
          {copied ? <CheckIcon className="size-3 text-success-ink" /> : <CopyIcon className="size-3" />}
        </button>
      </div>
      <div className="rounded-md border border-rule bg-paper-2/50 p-2.5">
        <p className="font-medium leading-snug whitespace-pre-wrap text-ink">{commit.subject}</p>
        {detail?.body && <CommitBody body={detail.body} />}
      </div>
      <CommitPeople commit={commit} detail={detail} avatars={avatars} onJump={onJump} />
      {detail && detail.coAuthors.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>Co-authors:</span>
          {detail.coAuthors.map((a) => (
            <span
              key={a.email}
              title={`${a.name} <${a.email}>`}
              className="relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-md bg-signal-soft text-[11px] font-medium text-signal-ink"
            >
              {initial(a.name)}
              <AvatarImg hash={avatars ? a.avatar : null} size={48} alt={a.name} />
            </span>
          ))}
        </div>
      )}
      {commit.parents.length > 1 && <p className="text-[11px] text-muted-foreground">Merge commit: changes shown against the first parent.</p>}
      <div className="border-t border-rule" />
      {error ? (
        <p className="rounded-md bg-danger-soft px-2.5 py-1.5 text-xs text-danger-ink">{error}</p>
      ) : !detail ? (
        <div className="flex justify-center py-4 text-muted-foreground">
          <Loader2Icon className="size-4 animate-spin" />
        </div>
      ) : (
        <CommitFiles files={detail.files} openFile={openFile} onOpen={onOpenFile} />
      )}
    </aside>
  );
}
