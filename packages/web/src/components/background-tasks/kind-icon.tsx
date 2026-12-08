import { BotIcon, TerminalIcon } from "lucide-react";
import type { BackgroundTask } from "@/lib/store";

interface KindIconProps {
  kind: BackgroundTask["kind"];
}

export function KindIcon({ kind }: KindIconProps) {
  return kind === "command" ? (
    <TerminalIcon className="size-3 shrink-0 text-muted-foreground" />
  ) : (
    <BotIcon className="size-3 shrink-0 text-muted-foreground" />
  );
}
