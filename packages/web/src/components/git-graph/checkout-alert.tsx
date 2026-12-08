import type { CheckoutAlertState } from "@/components/git-graph/git-graph.types";
import { Linkified } from "@/components/linkified";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";

export interface CheckoutAlertProps {
  alert: CheckoutAlertState | null;
  onClose: () => void;
}

/** Why a double-clicked branch couldn't be checked out (git's own message). */
export function CheckoutAlert({ alert, onClose }: CheckoutAlertProps) {
  return (
    <Dialog open={alert !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent role="alertdialog">
        <DialogTitle>Can't check out {alert?.ref}</DialogTitle>
        <DialogDescription className="scroll-quiet max-h-[50vh] overflow-y-auto break-words whitespace-pre-wrap">
          <Linkified text={alert?.message} />
        </DialogDescription>
        <DialogFooter>
          <Button variant="signal" autoFocus onClick={onClose}>
            OK
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
