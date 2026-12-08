import type { CloudLock } from "@my-ai-slaves/shared";
import { Loader2Icon, LogOutIcon, MonitorSmartphoneIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import type { LockAction } from "@/components/active-machine-lock/active-machine-lock.types";
import { tasksText } from "@/components/active-machine-lock/active-machine-lock.utils";
import { BlockingOverlay } from "@/components/active-machine-lock/blocking-overlay";
import { RunningHereNote } from "@/components/active-machine-lock/running-here-note";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/lib/utils";

interface LockOverlayProps {
  lock: CloudLock;
  name: string;
  confirming: boolean;
  busy: LockAction | null;
  error: string | null;
  /** The Take over here button. */
  takeOver: ReactNode;
  onWatch: () => void;
  onCancel: () => void;
  onSignOut: () => void;
}

/** Another machine is the active one: it can't be dismissed, only Take over here or Sign out end it. */
export function LockOverlay({ lock, name, confirming, busy, error, takeOver, onWatch, onCancel, onSignOut }: LockOverlayProps) {
  const active = lock.active;
  return (
    <BlockingOverlay describedBy="active-machine-detail">
      <MonitorSmartphoneIcon className="size-7 text-muted-foreground" aria-hidden />
      <div className="flex flex-col gap-1.5">
        <DialogPrimitive.Title className="title-display text-xl">My AI Slaves is active on {name}</DialogPrimitive.Title>
        <DialogPrimitive.Description id="active-machine-detail" className="text-sm text-muted-foreground">
          {active?.since ? `Active there since ${formatTime(active.since)}. ` : ""}Changes made there sync here.
        </DialogPrimitive.Description>
        {active && name !== active.name && active.name && <span className="label-mono text-[11px] text-muted-foreground">{active.name}</span>}
      </div>

      {lock.running.length > 0 && <RunningHereNote running={lock.running} onWatch={onWatch} />}

      {confirming && active && (
        <p className="rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning-ink" role="alert">
          {tasksText(active.runningTasks)} still running on {name}. They'll finish there.
        </p>
      )}
      {lock.takeOverPending && lock.offline && (
        <p className="text-[13px] text-muted-foreground">Can't reach Firebase right now. This one takes over as soon as it's back.</p>
      )}
      {error && (
        <p className="text-[13px] text-danger-ink" role="alert">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {takeOver}
        {confirming ? (
          <Button variant="ghost" disabled={busy !== null} onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <Button variant="ghost" disabled={busy !== null} onClick={onSignOut}>
            {busy === "sign-out" ? <Loader2Icon className="animate-spin" /> : <LogOutIcon />}
            Sign out
          </Button>
        )}
      </div>
    </BlockingOverlay>
  );
}
