import { Card, CardContent } from "@/components/ui/card";
import { Stat } from "@/pages/stats/components/stat";
import type { Totals } from "@/pages/stats/stats.types";
import { totalOf, usd } from "@/pages/stats/stats.utils";

interface TotalsCardProps {
  total: Totals;
}

/** Every run in the range added up, with Claude's cost estimate. */
export function TotalsCard({ total }: TotalsCardProps) {
  return (
    <Card>
      <CardContent className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        <Stat label="Total tokens" value={totalOf(total)} hero />
        <Stat label="Input" value={total.inputTokens} />
        <Stat label="Output" value={total.outputTokens} />
        <Stat label="Runs" value={total.runs} />
        <Stat label="Cache read" value={total.cacheReadTokens} />
        <Stat label="Cache write" value={total.cacheWriteTokens} />
        <div className="col-span-2 flex flex-col gap-1">
          <span className="label-mono text-muted-foreground">Est. API cost</span>
          <span className="num text-lg font-semibold text-ink">
            {total.costUsd === null ? "—" : usd.format(total.costUsd)}
          </span>
          <span className="text-[11px] text-muted-foreground">Claude&apos;s own estimate; subscriptions aren&apos;t billed this.</span>
        </div>
      </CardContent>
    </Card>
  );
}
