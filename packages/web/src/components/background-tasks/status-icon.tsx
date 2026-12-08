import { CheckIcon, LoaderIcon, SquareIcon, XIcon } from "lucide-react";
import type { BackgroundTask } from "@/lib/store";
import { cn } from "@/lib/utils";

interface StatusIconProps {
  status: BackgroundTask["status"];
  className?: string;
}

export function StatusIcon({ status, className }: StatusIconProps) {
  switch (status) {
    case "running":
      return <LoaderIcon className={cn("size-3.5 shrink-0 animate-spin text-signal-ink motion-reduce:animate-none", className)} />;
    case "completed":
      return <CheckIcon className={cn("size-3.5 shrink-0 text-success-ink", className)} />;
    case "failed":
      return <XIcon className={cn("size-3.5 shrink-0 text-danger-ink", className)} />;
    case "stopped":
      return <SquareIcon className={cn("size-3 shrink-0 text-muted-foreground", className)} />;
  }
}
