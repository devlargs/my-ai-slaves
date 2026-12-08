type ShowEarlierProps = {
  hidden: number;
  step: number;
  onMore: (step: number) => void;
};

/** "Show N earlier of M": loads the rows a long run keeps out of the page at first. */
export function ShowEarlier({ hidden, step, onMore }: ShowEarlierProps) {
  if (hidden <= 0) return null;
  return (
    <button
      type="button"
      onClick={() => onMore(step)}
      className="mb-1 cursor-pointer self-start text-[11px] text-muted-foreground underline-offset-2 hover:text-ink hover:underline"
    >
      Show {Math.min(hidden, step)} earlier of {hidden}
    </button>
  );
}
