import type { TaskView } from "@my-ai-slaves/shared";
import { SkillMark } from "@/components/skill-picker";
import { useRepoName } from "@/lib/hooks";
import { formatTime } from "@/lib/utils";
import { promptCount } from "../drafts";
import { taskRepos } from "../queue-list.utils";

type QueueCardMetaProps = { task: TaskView };

/** The card's second line: repos, account, prompts, skills, files and when it was queued. */
export function QueueCardMeta({ task }: QueueCardMetaProps) {
  const repoName = useRepoName();
  return (
    <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
      <span className="truncate" title={taskRepos(task).map(repoName).join(" + ")}>
        {repoName(task.repo)}
        {task.extraRepos.length > 0 && ` +${task.extraRepos.length}`}
      </span>
      {task.currentAccount && (
        <>
          <span aria-hidden>·</span>
          <span className="truncate">{task.currentAccount}</span>
        </>
      )}
      {promptCount(task) > 0 && (
        <>
          <span aria-hidden>·</span>
          <span className="shrink-0" title={[...(task.repoPromptIds ?? []), ...task.promptIds].join(", ")}>
            {promptCount(task)} prompt
            {promptCount(task) === 1 ? "" : "s"}
          </span>
        </>
      )}
      {task.skills?.length ? (
        <>
          <span aria-hidden>·</span>
          <SkillMark skills={task.skills} className="shrink" />
        </>
      ) : null}
      {task.attachments.length > 0 && (
        <>
          <span aria-hidden>·</span>
          <span className="shrink-0">
            {task.attachments.length} file{task.attachments.length === 1 ? "" : "s"}
          </span>
        </>
      )}
      <span className="num ml-auto shrink-0">{formatTime(task.createdAt)}</span>
    </div>
  );
}
