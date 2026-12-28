import { MenuIcon } from "lucide-react";
import type { QueueTally } from "@/components/app-shell/app-shell.types";
import { Mark } from "@/components/app-shell/mark";
import { QueueCounts } from "@/components/app-shell/queue-counts";
import { CloudSyncIndicator } from "@/components/cloud-sync";
import { Button } from "@/components/ui/button";

interface MobileTopBarProps {
  title: string | undefined;
  open: boolean;
  onOpen: () => void;
  connected: boolean;
  tally: QueueTally;
}

/** The slim top bar of narrow windows (below `lg`): the menu button, the page's name and the queue counts. */
export function MobileTopBar({ title, open, onOpen, connected, tally }: MobileTopBarProps) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-rule bg-paper-2 pr-3 pl-1.5 select-none lg:hidden">
      <Button
        size="icon"
        variant="ghost"
        className="size-9"
        aria-label="Open the menu"
        aria-expanded={open}
        aria-controls="main-nav"
        onClick={onOpen}
      >
        <MenuIcon />
      </Button>
      <Mark />
      <span className="title-display min-w-0 truncate text-[15px]">{title}</span>
      <span className="ml-auto flex shrink-0 items-center gap-1.5">
        <QueueCounts total={tally.total} running={tally.running} review={tally.review} answered={tally.answered} />
        <CloudSyncIndicator compact />
        {!connected && (
          <span role="status" aria-label="Reconnecting" title="Reconnecting…" className="size-1.5 rounded-full bg-danger" />
        )}
      </span>
    </header>
  );
}
