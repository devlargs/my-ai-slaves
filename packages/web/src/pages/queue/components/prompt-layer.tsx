import { CheckIcon, MinusIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type PromptLayerProps = { name: string; label: string; included: boolean };

/** One layer of what the CLI received: ticked when it had something in it, "(blank)" otherwise. */
export function PromptLayer({ name, label, included }: PromptLayerProps) {
  return (
    <span className={cn("inline-flex items-center gap-1", included ? "text-success-ink" : "text-muted-foreground")}>
      {included ? <CheckIcon className="size-3" /> : <MinusIcon className="size-3" />}
      {label}
      {!included && name !== "attachments" && <span className="text-muted-foreground"> (blank)</span>}
    </span>
  );
}
