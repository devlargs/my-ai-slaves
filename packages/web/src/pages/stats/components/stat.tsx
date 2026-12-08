import { cn } from "@/lib/utils";
import { Num } from "@/pages/stats/components/num";

interface StatProps {
  label: string;
  value: number;
  hero?: boolean;
}

export function Stat({ label, value, hero }: StatProps) {
  return (
    <div className="flex flex-col gap-1">
      <span className="label-mono text-muted-foreground">{label}</span>
      <span className={cn("font-semibold text-ink", hero ? "text-2xl" : "text-lg")}>
        <Num value={value} />
      </span>
    </div>
  );
}
