import { CloudIcon, CloudOffIcon, Loader2Icon, TriangleAlertIcon } from "lucide-react";
import type { ReactElement } from "react";
import { STATE_LABEL } from "@/components/cloud-sync/cloud-sync.types";
import { indicatorTitle, isTrouble } from "@/components/cloud-sync/cloud-sync.utils";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export interface CloudSyncIndicatorProps {
  compact?: boolean;
}

/** The sidebar's sync state: nothing while signed out, a quiet line when synced. */
export function CloudSyncIndicator({ compact = false }: CloudSyncIndicatorProps): ReactElement | null {
  const cloud = useStore((s) => s.cloud);
  if (!cloud || cloud.state === "signed-out") return null;
  const trouble = isTrouble(cloud.state);
  const Icon = cloud.state === "offline" ? CloudOffIcon : cloud.state === "error" ? TriangleAlertIcon : CloudIcon;
  const title = indicatorTitle(cloud);
  return (
    <a
      href="#/account"
      title={title}
      aria-label={`Cloud sync: ${title}`}
      className={cn(
        "flex items-center gap-1.5 rounded-md text-[11px] whitespace-nowrap transition-colors hover:text-ink",
        "focus-visible:outline-2 focus-visible:outline-(--color-focus)",
        trouble ? (cloud.state === "error" ? "text-danger-ink" : "text-warning-ink") : "text-muted-foreground",
      )}
    >
      {/* Only a sync in progress spins (it takes a moment); waiting to connect stays still. */}
      {cloud.state === "syncing" ? (
        <Loader2Icon className="size-3 animate-spin" />
      ) : (
        <Icon className="size-3" />
      )}
      {!compact && STATE_LABEL[cloud.state]}
    </a>
  );
}
