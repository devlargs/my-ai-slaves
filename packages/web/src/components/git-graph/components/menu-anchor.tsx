import { DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export interface MenuAnchorProps {
  x: number;
  y: number;
}

/** The invisible point a right-click menu opens from (where the click was). */
export function MenuAnchor({ x, y }: MenuAnchorProps) {
  return (
    <DropdownMenuTrigger asChild>
      <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: x, top: y }} />
    </DropdownMenuTrigger>
  );
}
