import type { CommitDetail, GraphCommit } from "@my-ai-slaves/shared";
import { AvatarImg } from "@/components/git-graph/components/avatar-img";
import { initial } from "@/components/git-graph/initials";

export interface CommitPeopleProps {
  commit: GraphCommit;
  detail: CommitDetail | null;
  avatars: boolean;
  onJump: (hash: string) => void;
}

/** The commit's author (and committer when it's someone else), and links to its parents. */
export function CommitPeople({ commit, detail, avatars, onJump }: CommitPeopleProps) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-signal-soft text-sm font-medium text-signal-ink">
        {initial(commit.author)}
        <AvatarImg hash={avatars ? commit.avatar || null : null} size={64} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-ink" title={commit.email}>
          {commit.author}
        </span>
        <span className="text-[11px] text-muted-foreground">authored {new Date(commit.date).toLocaleString()}</span>
        {detail?.committer && detail.committer !== commit.author && (
          <span className="text-[11px] text-muted-foreground">committed by {detail.committer}</span>
        )}
      </div>
      {commit.parents.length > 0 && (
        <div className="flex shrink-0 flex-col items-end text-[11px] text-muted-foreground">
          <span>{commit.parents.length > 1 ? "parents" : "parent"}</span>
          {commit.parents.map((p) => (
            <button key={p} type="button" className="cursor-pointer font-mono text-signal-ink hover:underline" onClick={() => onJump(p)}>
              {p.slice(0, 7)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
