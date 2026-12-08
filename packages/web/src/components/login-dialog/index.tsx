import { LoginFlow } from "@/components/login-dialog/login-flow";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

interface LoginDialogProps {
  accountId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Log an account in from the app, the same way the CLI does it on its own:
 * a sign-in page opens in your browser, you sign in there, and the login finishes by itself.
 */
export function LoginDialog({ accountId, open, onOpenChange }: LoginDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
        <DialogTitle>Log in: {accountId}</DialogTitle>
        <DialogDescription>
          You sign in on the provider&apos;s own website. The app never sees your password; the login is saved in this
          account&apos;s own config folder.
        </DialogDescription>
        {open && accountId && <LoginFlow accountId={accountId} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
