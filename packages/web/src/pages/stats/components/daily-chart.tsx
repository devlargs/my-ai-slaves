import type { UsageRecord } from "@my-ai-slaves/shared";
import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Range } from "@/pages/stats/stats.types";
import { compact, full, usageBuckets } from "@/pages/stats/stats.utils";

interface DailyChartProps {
  records: UsageRecord[];
  range: Range;
  today: number;
}

/** Tokens per day (per week when the range is longer than 90 days), one series. */
export function DailyChart({ records, range, today }: DailyChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const buckets = useMemo(() => usageBuckets(records, range, today), [records, range, today]);

  const max = Math.max(1, ...buckets.map((b) => b.tokens));
  const shown = hover !== null ? buckets[hover] : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tokens over time</CardTitle>
        <span className="text-[12px] text-muted-foreground" aria-live="polite">
          {shown ? (
            <>
              {shown.label} · <span className="num text-ink">{full.format(shown.tokens)}</span> tokens ·{" "}
              <span className="num">{shown.runs}</span> {shown.runs === 1 ? "run" : "runs"}
            </>
          ) : (
            <>
              Peak <span className="num text-ink">{compact.format(max === 1 ? 0 : max)}</span>
            </>
          )}
        </span>
      </CardHeader>
      <CardContent>
        <div className="flex h-40 items-end gap-0.5 border-b border-rule" onMouseLeave={() => setHover(null)}>
          {buckets.map((b, i) => (
            <div
              key={b.start}
              className="flex h-full min-w-0 flex-1 cursor-default items-end"
              onMouseEnter={() => setHover(i)}
              role="img"
              aria-label={`${b.label}: ${full.format(b.tokens)} tokens, ${b.runs} runs`}
            >
              <div
                className={cn(
                  "w-full rounded-t-[4px] transition-colors duration-150",
                  hover === i ? "bg-ink" : "bg-ink-2/70",
                )}
                style={{ height: b.tokens > 0 ? `max(2px, ${(b.tokens / max) * 100}%)` : 0 }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between font-mono text-[11px] text-muted-foreground">
          <span>{buckets[0]?.label.replace("Week of ", "")}</span>
          <span>Today</span>
        </div>
      </CardContent>
    </Card>
  );
}
