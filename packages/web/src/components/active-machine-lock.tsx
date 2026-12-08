import type { CloudActiveMachine, CloudStatus } from "@my-ai-slaves/shared";
import { CloudDownloadIcon, EyeIcon, Loader2Icon, LockIcon, LogOutIcon, MonitorSmartphoneIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ApiRequestError, api } from "@/lib/api";
import { openTaskInQueue } from "@/lib/open-task";
import { setCloudStatus, useStore } from "@/lib/store";
import { formatTime } from "@/lib/utils";

// One active machine at a time (cloud sync). While another machine is the active one, this covers
// every page: the server refuses changes and starts nothing new here. The pages stay mounted under it,
// so an unsaved edit in an open form is still there after Take over here. Signed out: never shown.

/** "your PC", or the full name ("Largs-MacBook-Pro (Mac)") when it's the same kind as this machine. */
function otherName(active: Pick<CloudActiveMachine, "kind" | "name"> | null, cloud: CloudStatus): string {
  if (!active) return "another computer";
  return active.kind !== cloud.machineName && active.kind !== "computer" ? `your ${active.kind}` : active.name || "another computer";
}

const tasks = (n: number) => (n === 1 ? "1 task is" : `${n} tasks are`);

export function ActiveMachineLock() {
  const cloud = useStore((s) => s.cloud);
  const lock = cloud?.lock;
  const locked = lock?.locked === true;
  const catchingUp = !locked ? (lock?.catchingUp ?? null) : null;
  const [watching, setWatching] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"take-over" | "sign-out" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The socket sends the status on connect; fetch it once too, so a locked machine never shows unlocked.
  useEffect(() => {
    if (!cloud) void api.cloudStatus().then(setCloudStatus).catch(() => {});
  }, [cloud]);

  useEffect(() => {
    if (locked) return;
    setWatching(false);
    setConfirming(false);
    setError(null);
  }, [locked]);

  if (cloud && catchingUp) return <CatchUpOverlay name={otherName(catchingUp, cloud)} fullName={catchingUp.name} />;
  if (!cloud || !lock || !locked) return null;
  const active = lock.active;
  const name = otherName(active, cloud);

  const call = async (kind: "take-over" | "sign-out") => {
    setBusy(kind);
    setError(null);
    try {
      setCloudStatus(await (kind === "take-over" ? api.cloudTakeOver() : api.cloudSignOut()));
      setConfirming(false);
    } catch (e) {
      setError(e instanceof ApiRequestError || e instanceof Error ? e.message : String(e));
      // Lost to another machine: show who is active now.
      void api.cloudStatus().then(setCloudStatus).catch(() => {});
    } finally {
      setBusy(null);
    }
  };

  const takeOver = () => {
    // Tasks still running on the active machine: say they'll finish there first.
    if ((active?.runningTasks ?? 0) > 0 && !confirming) setConfirming(true);
    else void call("take-over");
  };

  const takeOverButton = (
    <Button variant="signal" disabled={busy !== null || lock.takeOverPending} onClick={takeOver}>
      {busy === "take-over" || lock.takeOverPending ? <Loader2Icon className="animate-spin" /> : <LockIcon />}
      {lock.takeOverPending ? (lock.offline ? "Waiting for Firebase…" : "Taking over…") : busy === "take-over" ? "Taking over…" : "Take over here"}
    </Button>
  );

  // "Watch them read-only": the pages, with a bar on top instead of the overlay (changes are still refused).
  if (watching) {
    return (
      <div className="sticky top-0 z-30 border-b border-rule bg-paper-2 px-4 py-2 lg:px-8" role="status">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="flex min-w-0 items-center gap-1.5 text-[13px]">
            <EyeIcon className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0">Read-only: My AI Slaves is active on {name}.</span>
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setWatching(false)}>
              Back
            </Button>
            {takeOverButton}
          </span>
        </div>
      </div>
    );
  }

  return (
    <DialogPrimitive.Root open modal>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          className="fixed inset-0 z-[70] flex overflow-y-auto bg-paper focus:outline-none"
          // It can't be dismissed: only Take over here or Sign out end it.
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          aria-describedby="active-machine-detail"
        >
          <div className="m-auto flex w-full max-w-md flex-col gap-4 px-5 py-10">
            <MonitorSmartphoneIcon className="size-7 text-muted-foreground" aria-hidden />
            <div className="flex flex-col gap-1.5">
              <DialogPrimitive.Title className="title-display text-xl">My AI Slaves is active on {name}</DialogPrimitive.Title>
              <DialogPrimitive.Description id="active-machine-detail" className="text-sm text-muted-foreground">
                {active?.since ? `Active there since ${formatTime(active.since)}. ` : ""}Changes made there sync here.
              </DialogPrimitive.Description>
              {active && name !== active.name && active.name && <span className="label-mono text-[11px] text-muted-foreground">{active.name}</span>}
            </div>

            {lock.running.length > 0 && (
              <div className="flex flex-col gap-1.5 rounded-md border border-rule bg-surface px-3 py-2.5 text-[13px]">
                <span>{tasks(lock.running.length)} still running here and will finish.</span>
                <ul className="flex flex-col gap-0.5 text-muted-foreground">
                  {lock.running.slice(0, 5).map((t) => (
                    <li key={t.id} className="min-w-0 truncate">
                      {t.title}
                    </li>
                  ))}
                  {lock.running.length > 5 && <li>and {lock.running.length - 5} more</li>}
                </ul>
                <Button
                  size="sm"
                  variant="link"
                  className="self-start px-0"
                  onClick={() => {
                    setWatching(true);
                    const first = lock.running[0];
                    if (first) openTaskInQueue(first.id);
                  }}
                >
                  <EyeIcon />
                  Watch {lock.running.length === 1 ? "it" : "them"} (read-only)
                </Button>
              </div>
            )}

            {confirming && active && (
              <p className="rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning-ink" role="alert">
                {tasks(active.runningTasks)} still running on {name}. They'll finish there.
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
              {takeOverButton}
              {confirming ? (
                <Button variant="ghost" disabled={busy !== null} onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
              ) : (
                <Button variant="ghost" disabled={busy !== null} onClick={() => void call("sign-out")}>
                  {busy === "sign-out" ? <Loader2Icon className="animate-spin" /> : <LogOutIcon />}
                  Sign out
                </Button>
              )}
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/**
 * Active here, but this data folder's queue is missing changes the other computer made: its cloud drive hasn't
 * delivered them yet. Nothing starts and changes are refused until they arrive (this closes by itself) or
 * "Use this copy anyway".
 */
function CatchUpOverlay({ name, fullName }: { name: string; fullName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const keepThisCopy = async () => {
    setBusy(true);
    setError(null);
    try {
      setCloudStatus(await api.cloudUseLocalQueue());
    } catch (e) {
      setError(e instanceof ApiRequestError || e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogPrimitive.Root open modal>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          className="fixed inset-0 z-[70] flex overflow-y-auto bg-paper focus:outline-none"
          // It can't be dismissed: it closes once the queue arrives, or with "Use this copy anyway".
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          aria-describedby="catch-up-detail"
        >
          <div className="m-auto flex w-full max-w-md flex-col gap-4 px-5 py-10">
            <CloudDownloadIcon className="size-7 text-muted-foreground" aria-hidden />
            <div className="flex flex-col gap-1.5">
              <DialogPrimitive.Title className="title-display text-xl">Waiting for {name}'s queue</DialogPrimitive.Title>
              <DialogPrimitive.Description id="catch-up-detail" className="text-sm text-muted-foreground">
                The latest queue changes made on {name} haven't reached this data folder yet. Its cloud drive (Google
                Drive, say) has to finish uploading them there. This closes by itself once they arrive.
              </DialogPrimitive.Description>
              {name !== fullName && <span className="label-mono text-[11px] text-muted-foreground">{fullName}</span>}
            </div>
            <p className="text-[13px] text-muted-foreground">
              Using this copy now may lose the changes that haven't arrived: the next change here replaces them.
            </p>
            {error && (
              <p className="text-[13px] text-danger-ink" role="alert">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button variant="signal" disabled={busy} onClick={() => void keepThisCopy()}>
                {busy && <Loader2Icon className="animate-spin" />}
                Use this copy anyway
              </Button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
