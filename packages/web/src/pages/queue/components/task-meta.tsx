import type { TaskView } from "@my-ai-slaves/shared";
import { useRepoName } from "@/lib/hooks";
import { Meta } from "./meta";

type TaskMetaProps = { task: TaskView };

/** The task's facts under its title: repos, account, model, mode, where it started, its source and id. */
export function TaskMeta({ task }: TaskMetaProps) {
  const repoName = useRepoName();
  return (
    <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground">
      <Meta label="repo" value={repoName(task.repo)} />
      {task.extraRepos.length > 0 && <Meta label="also" value={task.extraRepos.map((x) => repoName(x.repo)).join(", ")} />}
      {task.currentAccount && <Meta label="account" value={task.currentAccount} />}
      {task.accountOverride && <Meta label="override" value={task.accountOverride} />}
      {task.model && <Meta label="model" value={task.model} />}
      {task.effort && <Meta label="effort" value={task.effort} />}
      {task.mode !== "auto" && <Meta label="mode" value={task.mode} />}
      {task.checkout && <Meta label="started on" value={`${task.checkout.ref}@${task.checkout.commit.slice(0, 7)}`} />}
      {!task.checkout && task.branch && <Meta label="old branch" value={task.branch.name} />}
      {task.source && (
        <div className="flex min-w-0 gap-1">
          <dt className="text-muted-foreground/70">from</dt>
          <dd className="truncate">
            <a href={task.source.url} target="_blank" rel="noreferrer" className="text-signal-ink hover:underline">
              Issue #{task.source.number}
            </a>
          </dd>
        </div>
      )}
      <Meta label="id" value={task.id} />
    </dl>
  );
}
