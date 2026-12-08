type SendBlockedNoteProps = { reason: string | null };

/** Why the box above wasn't sent (a paste marker whose text is gone), shown right under it. */
export function SendBlockedNote({ reason }: SendBlockedNoteProps) {
  if (!reason) return null;
  return (
    <p aria-live="polite" className="px-3 pb-2 text-[11px] text-danger-ink">
      {reason}
    </p>
  );
}
