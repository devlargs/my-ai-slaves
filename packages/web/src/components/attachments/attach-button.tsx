import { PaperclipIcon } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import type { AttachmentsState } from "./attachments.types";

type AttachButtonProps = { attachments: AttachmentsState; disabled?: boolean };

/** Paperclip button that opens the file picker. */
export function AttachButton({ attachments, disabled }: AttachButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        size="icon-sm"
        variant="ghost"
        title="Attach files (or paste / drop them)"
        aria-label="Attach files"
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        <PaperclipIcon />
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          attachments.add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </>
  );
}
