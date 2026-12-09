import type { ReactNode } from "react";

type MetaProps = { label: string; value: ReactNode };

/** One row of a task's facts table: a label in the left column, its value (wrapping) in the right. */
export function Meta({ label, value }: MetaProps) {
  return (
    <div className="contents">
      <dt className="text-muted-foreground/70">{label}</dt>
      <dd className="min-w-0 break-words text-ink-2">{value}</dd>
    </div>
  );
}
