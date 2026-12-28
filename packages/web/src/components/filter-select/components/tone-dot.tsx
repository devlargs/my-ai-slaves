import type { ReactElement } from "react";
import type { StatusTone } from "@/components/status.utils";
import { cn } from "@/lib/utils";

type ToneDotProps = { tone: StatusTone };

/** A still dot in a status's colour; always next to its name or count. */
export function ToneDot({ tone }: ToneDotProps): ReactElement {
  return (
    <span aria-hidden className={cn("size-2 shrink-0 rounded-full border border-current", !tone.hollow && "bg-current", tone.text)} />
  );
}
