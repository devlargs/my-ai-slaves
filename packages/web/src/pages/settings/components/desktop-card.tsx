import { ArrowUpRightIcon, FileTextIcon, FolderInputIcon, FolderOpenIcon, RefreshCwIcon } from "lucide-react";
import { InstallButton, RosettaNotice } from "@/components/desktop-update";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/input";
import { checkedLabel, desktop, desktopAction, useDesktop, useUpdateCheck } from "@/lib/desktop";
import { cn } from "@/lib/utils";
import { updateInProgress, updateLine } from "../desktop-app.utils";
import { DataFolderSize } from "./data-folder-size";

/** The desktop app's version, updates and data folder (only in the desktop app). */
export function DesktopCard() {
  const { info, update } = useDesktop();
  const { check, checking } = useUpdateCheck();
  if (!desktop || !info) return null;
  const status = update?.status ?? "idle";
  const checked = checkedLabel(update?.checkedAt ?? null);
  const line = updateLine(checking, status, update, checked);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Desktop app</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {update?.rosetta && !updateInProgress(status) && (
          <RosettaNotice update={update} className="max-w-md text-xs" />
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[13px] font-medium">
              My AI Slaves <span className="num">v{info.version}</span>
            </span>
            <span className={cn("text-xs", status === "error" ? "text-danger-ink" : "text-muted-foreground")}>{line}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {status === "available" && !update?.rosetta && <InstallButton newVersion={update?.newVersion ?? null} />}
            {status === "manual" && (
              <Button size="sm" variant="outline" onClick={() => void desktopAction(() => desktop!.openReleasePage())}>
                <ArrowUpRightIcon /> Release page
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={checking || updateInProgress(status)} onClick={check}>
              <RefreshCwIcon className={cn(checking && "animate-spin")} /> Check for updates
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Data folder</Label>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-rule bg-paper-2 px-2.5 py-1.5 font-mono text-xs" title={info.dataDir}>
              {info.dataDir}
            </code>
            <Button size="sm" variant="outline" onClick={() => void desktopAction(() => desktop!.openDataFolder())}>
              <FolderOpenIcon /> Open
            </Button>
            <Button size="sm" variant="outline" onClick={() => void desktopAction(() => desktop!.changeDataFolder())}>
              <FolderInputIcon /> Change…
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Settings, accounts, repos, the queue and activity, as plain JSON files. Changing the folder restarts the app on
            the new one and leaves this one as it is.
          </p>
          <DataFolderSize />
        </div>

        <div>
          <Button size="sm" variant="ghost" onClick={() => void desktopAction(() => desktop!.openLogFile())}>
            <FileTextIcon /> Open server log
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
