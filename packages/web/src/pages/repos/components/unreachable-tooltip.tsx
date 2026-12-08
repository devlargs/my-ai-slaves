import type { ReactNode } from "react";
import { Tooltip } from "@/components/ui/tooltip";

interface UnreachableTooltipProps {
  /** Why the repo can't be loaded, from its last check. */
  message: string | null | undefined;
  /** The warning icon the tooltip is on. */
  children: ReactNode;
}

/** "Unable to load the repo at this time", with the reason, on a repo's warning icon. */
export function UnreachableTooltip({ message, children }: UnreachableTooltipProps) {
  return (
    <Tooltip
      content={
        <>
          <span className="font-medium">Unable to load the repo at this time.</span>
          {message && <span className="mt-0.5 block text-paper/75">{message}</span>}
          <span className="mt-0.5 block text-paper/75">Tasks for it wait and start once it&apos;s back.</span>
        </>
      }
    >
      {children}
    </Tooltip>
  );
}
