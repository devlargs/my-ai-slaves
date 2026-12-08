import { CopyIcon } from "lucide-react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Markdown } from "@/components/markdown";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { replyCopyText, selectionInside } from "@/lib/reply-copy";

type ReplyRowProps = { text: string };

/** An agent reply. Right-click: a menu with Copy (the selection inside it, else the whole reply). */
export function ReplyRow({ text }: ReplyRowProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; copy: string } | null>(null);
  return (
    <div
      ref={ref}
      onContextMenu={(e) => {
        e.preventDefault();
        const selected = ref.current ? selectionInside(ref.current, window.getSelection()) : null;
        setMenu({ x: e.clientX, y: e.clientY, copy: replyCopyText(text, selected) });
      }}
    >
      <Markdown className="py-0.5">{text}</Markdown>
      {menu && (
        <DropdownMenu key={`${menu.x},${menu.y}`} open modal={false} onOpenChange={(o) => !o && setMenu(null)}>
          {/* In the body: the output rows are contained (`offscreen-skip`), which would pin a fixed anchor to the row. */}
          {createPortal(
            <DropdownMenuTrigger asChild>
              <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: menu.x, top: menu.y }} />
            </DropdownMenuTrigger>,
            document.body,
          )}
          <DropdownMenuContent align="start" side="bottom" className="min-w-36">
            <DropdownMenuItem onSelect={() => void navigator.clipboard?.writeText(menu.copy)}>
              <CopyIcon />
              Copy
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
