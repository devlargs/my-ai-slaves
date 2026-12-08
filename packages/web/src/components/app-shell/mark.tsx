/** Wordmark glyph: three stacked queue bars, the top one coral (the task being worked on). */
export function Mark() {
  return (
    <svg viewBox="0 0 20 20" className="size-5 shrink-0" aria-hidden>
      <rect x="2" y="3" width="16" height="4" rx="2" fill="var(--color-signal)" />
      <rect x="2" y="8.5" width="12" height="4" rx="2" fill="var(--color-ink)" />
      <rect x="2" y="14" width="8" height="4" rx="2" fill="var(--color-ink)" opacity="0.35" />
    </svg>
  );
}
