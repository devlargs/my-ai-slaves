import type { CloudStatus } from "@my-ai-slaves/shared";
import { LogOutIcon, RefreshCwIcon } from "lucide-react";
import type { ReactElement } from "react";
import { FormError } from "@/components/cloud-sync/components/form-error";
import { MachineList } from "@/components/cloud-sync/components/machine-list";
import { useSignedInActions } from "@/components/cloud-sync/use-signed-in-actions";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/lib/utils";

export interface SignedInProps {
  cloud: CloudStatus;
}

/** Signed in: who and where, Sync now / Sign out, and the machines seen. */
export function SignedIn({ cloud }: SignedInProps): ReactElement {
  const { busy, error, act } = useSignedInActions();
  const shownError = error ?? cloud.error;
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[13px]">
        <dt className="text-muted-foreground">Signed in as</dt>
        <dd className="truncate font-medium">{cloud.email}</dd>
        <dt className="text-muted-foreground">This computer</dt>
        <dd className="truncate">{cloud.machineName}</dd>
        <dt className="text-muted-foreground">Last synced</dt>
        <dd className="num">{cloud.lastSyncedAt ? formatTime(cloud.lastSyncedAt) : "Not yet"}</dd>
      </dl>
      {shownError && (
        <FormError message={shownError} className="rounded-md bg-danger-soft px-2.5 py-1.5 text-xs text-danger-ink" />
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy !== null || cloud.state === "needs-choice"} onClick={() => void act("sync")}>
          <RefreshCwIcon className={busy === "sync" || cloud.state === "syncing" ? "animate-spin" : undefined} /> Sync now
        </Button>
        <Button variant="ghost" disabled={busy !== null} onClick={() => void act("sign-out")}>
          <LogOutIcon /> Sign out
        </Button>
      </div>
      {cloud.machines.length > 0 && <MachineList machines={cloud.machines} />}
    </div>
  );
}
