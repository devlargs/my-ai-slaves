import { CloudDownloadIcon, Loader2Icon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { BlockingOverlay } from "@/components/active-machine-lock/blocking-overlay";
import { useKeepLocalQueue } from "@/components/active-machine-lock/use-keep-local-queue";
import { Button } from "@/components/ui/button";

interface CatchUpOverlayProps {
  name: string;
  fullName: string;
}

/**
 * Active here, but this data folder's queue is missing changes the other computer made: its cloud drive hasn't
 * delivered them yet. Nothing starts and changes are refused until they arrive (this closes by itself) or
 * "Use this copy anyway".
 */
export function CatchUpOverlay({ name, fullName }: CatchUpOverlayProps) {
  const { busy, error, keepThisCopy } = useKeepLocalQueue();

  return (
    <BlockingOverlay describedBy="catch-up-detail">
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
    </BlockingOverlay>
  );
}
