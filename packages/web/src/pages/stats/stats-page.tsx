import { RefreshCwIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { pageColumn } from "@/lib/page-column";
import { DailyChart } from "@/pages/stats/components/daily-chart";
import { PerAccountCard } from "@/pages/stats/components/per-account-card";
import { TotalsCard } from "@/pages/stats/components/totals-card";
import { RANGES, type Range } from "@/pages/stats/stats.types";
import { useStatsPage } from "@/pages/stats/use-stats-page";

export function StatsPage() {
  const { accounts, loading, reload, range, setRange, today, records, total, perAccount } = useStatsPage();

  return (
    <div className={pageColumn}>
      <PageHeader
        title="Statistics"
        description="Tokens your tasks used, per subscription and overall, as the CLIs reported them for each run."
        actions={
          <>
            <Select
              aria-label="Time range"
              value={range}
              onValueChange={(v) => setRange(v as Range)}
              options={RANGES}
            />
            <Button variant="outline" size="sm" onClick={() => void reload()} disabled={loading}>
              <RefreshCwIcon /> Refresh
            </Button>
          </>
        }
      />

      <TotalsCard total={total} />

      <DailyChart records={records} range={range} today={today} />

      <PerAccountCard perAccount={perAccount} total={total} accounts={accounts} />
    </div>
  );
}
