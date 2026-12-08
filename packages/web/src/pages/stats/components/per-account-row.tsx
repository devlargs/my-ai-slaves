import { ProviderLabel } from "@/components/status";
import { Num } from "@/pages/stats/components/num";
import type { AccountTotals } from "@/pages/stats/stats.types";
import { totalOf } from "@/pages/stats/stats.utils";

interface PerAccountRowProps {
  row: AccountTotals;
  /** Every subscription's tokens added up (this row's share is of it). */
  allTokens: number;
}

export function PerAccountRow({ row: { id, account, totals }, allTokens }: PerAccountRowProps) {
  const sum = totalOf(totals);
  const share = allTokens > 0 ? sum / allTokens : 0;
  return (
    <tr className="border-b border-rule last:border-b-0">
      <td className="px-4 py-2.5">
        <div className="flex flex-col gap-0.5">
          <span className="font-medium text-ink">{id}</span>
          <span className="flex items-center gap-1.5">
            <ProviderLabel provider={account.provider} />
            {account.email && <span className="truncate text-[11px] text-muted-foreground">{account.email}</span>}
            {account.host && <span className="font-mono text-[11px] text-muted-foreground">@{account.host}</span>}
          </span>
        </div>
      </td>
      <td className="px-3 py-2.5 text-right"><Num value={totals.runs} /></td>
      <td className="px-3 py-2.5 text-right"><Num value={totals.inputTokens} /></td>
      <td className="px-3 py-2.5 text-right"><Num value={totals.outputTokens} /></td>
      <td className="px-3 py-2.5 text-right"><Num value={totals.cacheReadTokens} /></td>
      <td className="px-3 py-2.5 text-right"><Num value={totals.cacheWriteTokens} /></td>
      <td className="px-4 py-2.5 text-right">
        <div className="flex flex-col items-end gap-1">
          <span className="font-medium text-ink"><Num value={sum} /></span>
          <span
            className="h-1 w-20 overflow-hidden rounded-full bg-paper-3"
            title={`${Math.round(share * 100)}% of all tokens`}
          >
            <span className="block h-full rounded-full bg-ink-2" style={{ width: `${share * 100}%` }} />
          </span>
        </div>
      </td>
    </tr>
  );
}
