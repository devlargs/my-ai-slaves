import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Linkified } from "@/components/linkified";
import { ActionField } from "@/components/git-graph/components/action-field";
import type { ActionSpec } from "@/components/git-graph/menu.types";
import { useActionDialog } from "@/components/git-graph/use-action-dialog";

export interface ActionDialogProps {
  spec: ActionSpec | null;
  onClose: () => void;
}

export function ActionDialog({ spec, onClose }: ActionDialogProps) {
  const { values, setValue, busy, error, ready, submit } = useActionDialog(spec, onClose);
  return (
    <Dialog open={spec !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{spec?.title}</DialogTitle>
        {spec?.description && (
          <DialogDescription asChild>
            <div>{spec.description}</div>
          </DialogDescription>
        )}
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {spec?.fields?.map((f, i) => (
            <ActionField key={f.key} field={f} value={values[f.key] ?? ""} autoFocus={i === 0} onChange={(v) => setValue(f.key, v)} />
          ))}
          {error && (
            <p className="rounded-md bg-danger-soft px-2.5 py-1.5 text-xs whitespace-pre-wrap text-danger-ink">
              <Linkified text={error} />
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant={spec?.destructive ? "destructive" : "signal"} disabled={!ready || busy}>
              {busy && <Loader2Icon className="animate-spin" />}
              {spec?.confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
