import type { AccountView, UsageRecord, UsageStatsResponse } from "@my-ai-slaves/shared";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { useStore } from "@/lib/store";
import { storageGet, storageSet } from "@/lib/utils";
import { type AccountTotals, RANGE_KEY, type Range, type Totals } from "@/pages/stats/stats.types";
import { dayStart, recordsInRange, storedRange, sumUsage, totalsPerAccount } from "@/pages/stats/stats.utils";

export interface StatsPageModel {
  accounts: AccountView[];
  loading: boolean;
  reload: () => Promise<unknown>;
  range: Range;
  setRange: (r: Range) => void;
  today: number;
  records: UsageRecord[];
  total: Totals;
  perAccount: AccountTotals[];
}

/** The usage records in the picked range (remembered), added up overall and per subscription. */
export function useStatsPage(): StatsPageModel {
  const accounts = useStore((s) => s.accounts);
  // The server leaves a deleted subscription's runs out, so the numbers are fetched again when the list changes.
  const accountIds = accounts.map((a) => a.id).join("\n");
  const { data, loading, reload } = useApi<UsageStatsResponse>(() => api.usageStats(), [accountIds], "stats-usage");
  const [range, setRangeState] = useState<Range>(() => storedRange(storageGet(RANGE_KEY)));
  const setRange = (r: Range) => {
    setRangeState(r);
    storageSet(RANGE_KEY, r);
  };

  const today = dayStart(new Date());
  const records = useMemo(() => recordsInRange(data?.records ?? [], accounts, range, today), [data, accounts, range, today]);
  const total = useMemo(() => sumUsage(records), [records]);
  const perAccount = useMemo(() => totalsPerAccount(records, accounts), [records, accounts]);

  return { accounts, loading, reload, range, setRange, today, records, total, perAccount };
}
