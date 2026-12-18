import type { TaskView } from "@my-ai-slaves/shared";
import { useRepoName } from "@/lib/hooks";
import { useStore } from "@/lib/store/state";
import { Meta } from "./meta";
import { FACT_ICONS } from "./task-meta.types";
import { latestReportedModel, type TaskFactValue, taskFacts } from "./task-meta.utils";

type TaskMetaProps = { task: TaskView };

type FactValueProps = { value: TaskFactValue };

function FactValue({ value }: FactValueProps) {
  if (value.kind === "issue") {
    return (
      <a href={value.url} target="_blank" rel="noreferrer" className="text-signal-ink hover:underline">
        Issue #{value.number}
      </a>
    );
  }
  return <span className={value.code ? "font-mono text-[11px]" : undefined}>{value.text}</span>;
}

/** The task's facts under its title as a two-column table in a quiet panel: label on the left, value on the right. */
export function TaskMeta({ task }: TaskMetaProps) {
  const repoName = useRepoName();
  const reportedModel = useStore((s) => latestReportedModel(s.live[task.id]?.items));
  const facts = taskFacts(task, repoName, reportedModel);
  return (
    <dl className="mt-3 grid grid-cols-[max-content_minmax(0,1fr)] items-baseline gap-x-5 gap-y-1 rounded-lg border border-rule bg-paper-2/60 px-3.5 py-2.5">
      {facts.map((fact) => (
        <Meta key={fact.label} label={fact.label} icon={FACT_ICONS[fact.label]} value={<FactValue value={fact.value} />} />
      ))}
    </dl>
  );
}
