import type { TaskView } from "@my-ai-slaves/shared";
import { useRepoName } from "@/lib/hooks";
import { Meta } from "./meta";
import { taskFacts } from "./task-meta.utils";

type TaskMetaProps = { task: TaskView };

/** The task's facts under its title as a two-column table: label on the left, value on the right. */
export function TaskMeta({ task }: TaskMetaProps) {
  const repoName = useRepoName();
  const facts = taskFacts(task, repoName);
  return (
    <dl className="mt-1.5 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground">
      {facts.map((fact) => (
        <Meta
          key={fact.label}
          label={fact.label}
          value={
            fact.value.kind === "issue" ? (
              <a href={fact.value.url} target="_blank" rel="noreferrer" className="text-signal-ink hover:underline">
                Issue #{fact.value.number}
              </a>
            ) : (
              fact.value.text
            )
          }
        />
      ))}
    </dl>
  );
}
