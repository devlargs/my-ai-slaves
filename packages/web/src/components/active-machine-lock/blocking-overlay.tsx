import { Dialog as DialogPrimitive } from "radix-ui";
import type { ReactNode } from "react";

interface BlockingOverlayProps {
  /** The id of the description element. */
  describedBy: string;
  children: ReactNode;
}

/** A full-window screen over every page that can't be dismissed: only its own buttons (or the state changing) end it. */
export function BlockingOverlay({ describedBy, children }: BlockingOverlayProps) {
  return (
    <DialogPrimitive.Root open modal>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          className="fixed inset-0 z-[70] flex overflow-y-auto bg-paper focus:outline-none"
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          aria-describedby={describedBy}
        >
          <div className="m-auto flex w-full max-w-md flex-col gap-4 px-5 py-10">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
