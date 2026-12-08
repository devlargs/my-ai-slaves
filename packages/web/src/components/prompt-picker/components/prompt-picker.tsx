import { LibraryBigIcon } from "lucide-react";
import { type ReactElement, type ReactNode, useState } from "react";
import { PickerSection } from "@/components/prompt-picker/components/picker-section";
import { Prune } from "@/components/prompt-picker/components/prune";
import type { PromptSection } from "@/components/prompt-picker/prompt-picker.types";
import { tickedCount } from "@/components/prompt-picker/prompt-picker.utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export interface PromptPickerProps {
  sections: PromptSection[];
  footer: ReactNode;
}

/** Toolbar button + popover to tick which prompts go with the message being written. */
export function PromptPicker({ sections, footer }: PromptPickerProps): ReactElement {
  const [open, setOpen] = useState(false);
  const count = tickedCount(sections);

  return (
    <>
      {sections.map((s) => (
        <Prune key={s.key} section={s} />
      ))}
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (o) for (const s of sections) s.source.reload();
        }}
      >
        <PopoverTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            className={cn("gap-1 px-2", count > 0 && "text-ink")}
            title="Pick the prompts to send with this message"
            aria-label="Prompts"
          >
            <LibraryBigIcon />
            Prompts
            {count > 0 && <span className="num rounded-full bg-ink px-1.5 text-[10px] leading-4 text-paper">{count}</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent side="top">
          <div className="scroll-quiet max-h-96 overflow-auto">
            {sections.map((section, i) => (
              <PickerSection key={section.key} section={section} first={i === 0} onNavigate={() => setOpen(false)} />
            ))}
          </div>
          <p className="border-t border-rule px-3 py-2 text-[11px] leading-snug text-muted-foreground">{footer}</p>
        </PopoverContent>
      </Popover>
    </>
  );
}
