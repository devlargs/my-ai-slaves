type MissingFilesNoteProps = { prompt: { missingAttachmentIds?: string[] } };

/**
 * A synced prompt's screenshots are references only (cloud sync never uploads files): the ones not
 * on this computer get this note instead of a broken preview.
 */
export function MissingFilesNote({ prompt }: MissingFilesNoteProps) {
  const count = prompt.missingAttachmentIds?.length ?? 0;
  if (count === 0) return null;
  return (
    <p className="text-[11px] text-muted-foreground">
      {count === 1 ? "Screenshot not on this computer" : `${count} screenshots not on this computer`} (added on another one;
      files don&apos;t sync).
    </p>
  );
}
