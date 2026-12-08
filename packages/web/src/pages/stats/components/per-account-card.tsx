import type { AccountView } from "@my-ai-slaves/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PerAccountRow } from "@/pages/stats/components/per-account-row";
import type { AccountTotals, Totals } from "@/pages/stats/stats.types";
import { totalOf } from "@/pages/stats/stats.utils";

interface PerAccountCardProps {
  perAccount: AccountTotals[];
  total: Totals;
  accounts: AccountView[];
}

/** The Per subscription table: each subscription's runs and tokens, and its share of them all. */
export function PerAccountCard({ perAccount, total, accounts }: PerAccountCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Per subscription</CardTitle>
      </CardHeader>
      {perAccount.length === 0 ? (
        <CardContent className="text-[13px] text-muted-foreground">No accounts yet. Add one on the Settings page.</CardContent>
      ) : (
        <div data-hscroll className="scroll-quiet overflow-x-auto">
          <table className="w-full text-[13px] whitespace-nowrap">
            <thead>
              <tr className="border-b border-rule text-left text-muted-foreground">
                <th className="px-4 py-2 font-medium">Account</th>
                <th className="px-3 py-2 text-right font-medium">Runs</th>
                <th className="px-3 py-2 text-right font-medium">Input</th>
                <th className="px-3 py-2 text-right font-medium">Output</th>
                <th className="px-3 py-2 text-right font-medium">Cache read</th>
                <th className="px-3 py-2 text-right font-medium">Cache write</th>
                <th className="px-4 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {perAccount.map((row) => (
                <PerAccountRow key={row.id} row={row} allTokens={totalOf(total)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {accounts.some((a) => a.provider === "cursor-agent") && (
        <p className="border-t border-rule px-4 py-2.5 text-[11px] text-muted-foreground">
          Cursor Agent doesn&apos;t report token counts in its output, so its runs are counted but may show no tokens.
        </p>
      )}
    </Card>
  );
}
