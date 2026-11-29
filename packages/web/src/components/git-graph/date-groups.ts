const DAY = 86_400_000;

/** Whole calendar days (local time) from `date` back to `now`; 0 = the same day. */
function daysAgo(date: Date, now: Date): number {
  const a = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((b - a) / DAY);
}

/** GitKraken's date bucket for a commit: "today", "yesterday", "3 days ago", "last week", "2 months ago"… */
export function dateBucket(iso: string, now: Date = new Date()): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const days = Math.max(0, daysAgo(d, now));
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 14) return "last week";
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 60) return "last month";
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  if (days < 730) return "last year";
  return `${Math.floor(days / 365)} years ago`;
}

/**
 * The date divider for each graph row: the bucket's label on the first row of every new bucket, null
 * elsewhere. Rows without a date (the WIP row) never get one and don't break a bucket.
 */
export function dateDividers(dates: (string | null | undefined)[], now: Date = new Date()): (string | null)[] {
  let last: string | null = null;
  return dates.map((iso) => {
    if (!iso) return null;
    const bucket = dateBucket(iso, now);
    if (!bucket || bucket === last) return null;
    last = bucket;
    return bucket;
  });
}
