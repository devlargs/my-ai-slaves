import type { CloudLock } from "@my-ai-slaves/shared";
import { Loader2Icon, LockIcon } from "lucide-react";
import type { LockAction } from "@/components/active-machine-lock/active-machine-lock.types";
import { takeOverLabel } from "@/components/active-machine-lock/active-machine-lock.utils";
import { Button } from "@/components/ui/button";

interface TakeOverButtonProps {
  lock: CloudLock;
  busy: LockAction | null;
  onClick: () => void;
}

export function TakeOverButton({ lock, busy, onClick }: TakeOverButtonProps) {
  return (
    <Button variant="signal" disabled={busy !== null || lock.takeOverPending} onClick={onClick}>
      {busy === "take-over" || lock.takeOverPending ? <Loader2Icon className="animate-spin" /> : <LockIcon />}
      {takeOverLabel(lock, busy)}
    </Button>
  );
}
