import { Loader2Icon, RefreshCwIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { pageColumn } from "@/lib/page-column";
import { cn } from "@/lib/utils";
import { NoScripts } from "@/pages/scripts/components/no-scripts";
import { ScriptRow } from "@/pages/scripts/components/script-row";
import { useScriptsPage } from "@/pages/scripts/use-scripts-page";

export { useRunningScripts } from "@/pages/scripts/use-running-scripts";

export function ScriptsPage() {
  const page = useScriptsPage();
  const { scripts, refreshing } = page;

  return (
    <div className={pageColumn}>
      <PageHeader
        title="Running Scripts"
        description="The repo scripts started from the Repos page that are running now, and the ports they listen on."
        actions={
          <Button variant="outline" size="sm" disabled={refreshing} onClick={() => void page.refresh()}>
            <RefreshCwIcon className={cn(refreshing && "animate-spin")} /> Refresh
          </Button>
        }
      />

      {scripts === null ? (
        <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Loader2Icon className="size-3.5 animate-spin" /> Loading…
        </span>
      ) : scripts.length === 0 ? (
        <NoScripts />
      ) : (
        <div className="flex flex-col gap-2">
          {scripts.map((s) => (
            <ScriptRow
              key={s.id}
              script={s}
              expanded={page.isOpen(s.id)}
              onToggle={() => page.toggle(s.id)}
              stopping={page.isStopping(s.id)}
              onStop={() => void page.stop(s)}
              rerunning={page.isRerunning(s.id)}
              onRerun={() => void page.rerun(s)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
