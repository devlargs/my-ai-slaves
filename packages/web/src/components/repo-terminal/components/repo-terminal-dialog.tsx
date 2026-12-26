import type { ReactElement } from "react";
import { TerminalPanel } from "@/components/repo-terminal/components/terminal-panel";
import { Dialog, DialogContent } from "@/components/ui/dialog";

export interface RepoTerminalDialogProps {
  repoId: string;
  repoName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** A shell in the repo's folder. Closing the dialog leaves it running. */
export function RepoTerminalDialog({ repoId, repoName, open, onOpenChange }: RepoTerminalDialogProps): ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="h-[min(44rem,calc(100vh-2rem))] max-h-none w-[calc(100vw-2rem)] max-w-5xl p-4"
        hideClose
        // Escape belongs to what runs in the terminal (vim, a menu), and the terminal takes the focus itself.
        onEscapeKeyDown={(e) => e.preventDefault()}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <TerminalPanel repoId={repoId} repoName={repoName} />
      </DialogContent>
    </Dialog>
  );
}
