import type { CloudStatus } from "@my-ai-slaves/shared";
import { LaptopIcon, MonitorIcon } from "lucide-react";
import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { formatTime } from "@/lib/utils";

export interface MachineListProps {
  machines: CloudStatus["machines"];
}

/** The machines seen on this account: which is this one, which is active, what runs there. */
export function MachineList({ machines }: MachineListProps): ReactElement {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="label-mono text-[11px] text-muted-foreground">Machines seen (one is active at a time)</span>
      <ul className="flex flex-col gap-1">
        {machines.map((m) => {
          const Icon = m.platform === "darwin" ? LaptopIcon : MonitorIcon;
          return (
            <li key={m.id} className="flex min-w-0 items-center gap-2 rounded-md border border-rule bg-surface px-2.5 py-1.5 text-[13px]">
              <Icon className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate">{m.name}</span>
              {m.current && <Badge variant="secondary">this one</Badge>}
              {m.active && <Badge variant="success">active</Badge>}
              {!!m.runningTasks && (
                <span className="shrink-0 text-[11px] whitespace-nowrap text-muted-foreground">{m.runningTasks} running</span>
              )}
              <span className="ml-auto shrink-0 text-[11px] whitespace-nowrap text-muted-foreground">
                {m.lastSeenAt ? `seen ${formatTime(m.lastSeenAt)}` : ""}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
