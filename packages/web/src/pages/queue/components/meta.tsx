type MetaProps = { label: string; value: string };

/** One "label value" pair in a task's meta line. */
export function Meta({ label, value }: MetaProps) {
  return (
    <div className="flex min-w-0 gap-1">
      <dt className="text-muted-foreground/70">{label}</dt>
      <dd className="truncate text-ink-2">{value}</dd>
    </div>
  );
}
