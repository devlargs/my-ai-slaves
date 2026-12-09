import { RefreshCwIcon } from "lucide-react";
import { formatBytes } from "@/components/attachments";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { topDataItems, usageBarWidth } from "../desktop-app.utils";

/** How much the data folder uses: measured when the card opens and on Refresh only. */
export function DataFolderSize() {
  const { data, loading, error, reload } = useApi(() => api.getDataUsage(), [], "data-usage");
  const top = topDataItems(data);
  return (
    <div className="mt-1 flex flex-col gap-2 rounded-md border border-rule px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px]">
          {data ? (
            <>
              Uses <span className="num font-medium">{formatBytes(data.bytes)}</span>
              <span className="text-muted-foreground">
                {" "}
                · <span className="num">{data.files.toLocaleString()}</span> {data.files === 1 ? "file" : "files"}
              </span>
            </>
          ) : error ? (
            <span className="text-danger-ink">Couldn't measure the folder: {error}</span>
          ) : (
            <span className="text-muted-foreground">Measuring the folder…</span>
          )}
        </span>
        <Button size="sm" variant="ghost" disabled={loading} onClick={() => void reload()}>
          <RefreshCwIcon className={cn(loading && "animate-spin")} /> Refresh
        </Button>
      </div>
      {top.length > 0 && (
        <ul className="flex flex-col gap-1">
          {top.map((item) => (
            <li key={item.name} className="flex items-center gap-3 text-xs">
              <span className="min-w-0 flex-1 truncate font-mono" title={item.name}>
                {item.name}
                {item.dir && "/"}
              </span>
              <span className="h-1 w-16 shrink-0 overflow-hidden rounded-full bg-paper-2 max-sm:hidden">
                <span
                  className="block h-full rounded-full bg-muted-foreground/50"
                  style={{ width: usageBarWidth(item.bytes, data?.bytes) }}
                />
              </span>
              <span className="num w-16 shrink-0 text-right text-muted-foreground">{formatBytes(item.bytes)}</span>
            </li>
          ))}
        </ul>
      )}
      {data?.cloudDrive && (
        <p className="text-[11px] text-muted-foreground">
          This folder is in {data.cloudDrive}: everything in it is synced there and counts toward that storage.
        </p>
      )}
    </div>
  );
}
