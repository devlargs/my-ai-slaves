import { FilePenLineIcon, XIcon } from "lucide-react";

type EditingDraftBarProps = { title: string; onStop: () => void };

/** Says which draft the composer is editing, with a button to stop editing it. */
export function EditingDraftBar({ title, onStop }: EditingDraftBarProps) {
  return (
    <div className="flex items-center gap-1.5 border-b border-rule px-2.5 py-1 text-[11px] text-muted-foreground">
      <FilePenLineIcon className="size-3 shrink-0" />
      <span className="min-w-0 truncate">
        Editing draft <span className="text-ink-2">{title}</span>
      </span>
      <button
        type="button"
        className="ml-auto shrink-0 cursor-pointer rounded-sm p-0.5 hover:bg-paper-2 hover:text-ink"
        title="Stop editing the draft (keeps it in the queue and the text here)"
        aria-label="Stop editing the draft"
        onClick={onStop}
      >
        <XIcon className="size-3" />
      </button>
    </div>
  );
}
