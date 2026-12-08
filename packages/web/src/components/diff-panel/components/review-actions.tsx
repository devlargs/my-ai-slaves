import type { TaskView } from "@my-ai-slaves/shared";
import { CheckCheckIcon, Trash2Icon } from "lucide-react";
import { type ReactElement, useState } from "react";
import { ConfirmButton } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { api, attempt } from "@/lib/api";

export interface ReviewActionsProps {
  task: TaskView;
  onDone: () => void;
}

/** Mark as finished + Discard: in the Diff tab, or on their own for Ask/Plan tasks (they change nothing, so no diff). */
export function ReviewActions({ task, onDone }: ReviewActionsProps): ReactElement {
  const [busy, setBusy] = useState(false);
  const finish = async () => {
    setBusy(true);
    const ok = await attempt(api.finishTask(task.id));
    setBusy(false);
    if (ok) onDone();
  };
  const discard = async () => {
    if (await attempt(api.discardTask(task.id))) onDone();
  };
  return (
    <>
      <Button size="sm" variant="signal" disabled={busy} onClick={finish}>
        <CheckCheckIcon /> Mark as finished
      </Button>
      <ConfirmButton
        size="sm"
        variant="ghost"
        className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
        title="Discard this task?"
        description="Removes it from the queue. Nothing in the repo is touched: its changes stay where the agent left them."
        confirmLabel="Discard"
        disabled={busy}
        onConfirm={discard}
      >
        <Trash2Icon /> Discard
      </ConfirmButton>
    </>
  );
}
