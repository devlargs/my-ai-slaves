import type { CloudStatus } from "@my-ai-slaves/shared";
import { CloudIcon, Loader2Icon } from "lucide-react";
import type { ReactElement } from "react";
import { CHOICES } from "@/components/cloud-sync/cloud-sync.types";
import { useCloudChoice } from "@/components/cloud-sync/use-cloud-choice";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface ChoiceDialogProps {
  cloud: CloudStatus;
}

/** Asked once, on the first sign-in, when both the cloud and this computer have settings. */
export function ChoiceDialog({ cloud }: ChoiceDialogProps): ReactElement {
  const { busy, error, dismissed, setDismissed, open, pick } = useCloudChoice(cloud);
  return (
    <>
      {cloud.state === "needs-choice" && dismissed && (
        <div className="px-4 pb-4">
          <Button variant="signal" onClick={() => setDismissed(false)}>
            <CloudIcon /> Choose how to sync
          </Button>
        </div>
      )}
      <Dialog open={open} onOpenChange={(o) => !o && setDismissed(true)}>
        <DialogContent>
          <DialogTitle>Both have settings</DialogTitle>
          <DialogDescription>
            The cloud already has settings, and so does this {cloud.machineName}. Pick how to bring them together. Your
            files are backed up first (Settings → Repaired data files lists the copies).
          </DialogDescription>
          <div className="flex flex-col gap-2">
            {CHOICES.map((c) => (
              <button
                key={c.choice}
                type="button"
                disabled={busy !== null}
                onClick={() => void pick(c.choice)}
                className={cn(
                  "flex cursor-pointer flex-col items-start gap-0.5 rounded-lg border border-rule bg-surface px-3 py-2.5 text-left transition-colors hover:border-rule-strong",
                  "focus-visible:outline-2 focus-visible:outline-(--color-focus) disabled:cursor-default disabled:opacity-60",
                )}
              >
                <span className="flex items-center gap-2 text-[13px] font-medium">
                  {busy === c.choice && <Loader2Icon className="size-3.5 animate-spin" />}
                  {c.title(cloud.machineName)}
                </span>
                <span className="text-xs text-muted-foreground">{c.detail}</span>
              </button>
            ))}
          </div>
          {error && <p className="text-xs text-danger-ink">{error}</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}
