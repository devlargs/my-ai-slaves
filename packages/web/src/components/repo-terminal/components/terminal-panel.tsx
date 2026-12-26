import { Loader2Icon, RotateCwIcon, SquareIcon } from "lucide-react";
import type { ReactElement } from "react";
import { statusText } from "@/components/repo-terminal/repo-terminal.utils";
import { useRepoTerminal } from "@/components/repo-terminal/use-repo-terminal";
import { Button } from "@/components/ui/button";
import { DialogCloseButton, DialogDescription, DialogTitle } from "@/components/ui/dialog";

interface TerminalPanelProps {
  repoId: string;
  repoName: string;
}

/** The terminal with its title row: End while it runs, Start again once it has ended. */
export function TerminalPanel({ repoId, repoName }: TerminalPanelProps): ReactElement {
  const { setHost, status, exitCode, error, busy, end, startAgain } = useRepoTerminal(repoId);
  return (
    <>
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <DialogTitle className="truncate">{repoName}</DialogTitle>
          <DialogDescription className="text-xs">{statusText(status, exitCode)}</DialogDescription>
        </div>
        {status === "running" && (
          <Button size="sm" variant="outline" disabled={busy} title="End the shell and what runs in it" onClick={() => void end()}>
            {busy ? <Loader2Icon className="animate-spin" /> : <SquareIcon />} End
          </Button>
        )}
        {status === "ended" && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void startAgain()}>
            {busy ? <Loader2Icon className="animate-spin" /> : <RotateCwIcon />} Start again
          </Button>
        )}
        <DialogCloseButton />
      </div>
      {error && <p className="rounded-md bg-danger-soft px-2.5 py-1.5 text-xs break-words text-danger-ink">{error}</p>}
      <div className="min-h-0 flex-1 rounded-lg border border-rule bg-paper p-2">
        <div ref={setHost} className="size-full overflow-hidden" />
      </div>
    </>
  );
}
