import { BackBar } from "@/components/page-header";
import { cn } from "@/lib/utils";
import { HistoryDetail } from "@/pages/history/components/history-detail";
import { HistoryList } from "@/pages/history/components/history-list";
import { useHistoryPage } from "@/pages/history/use-history-page";

export function HistoryPage() {
  const page = useHistoryPage();
  const { item } = page;

  return (
    <div className="flex h-full min-h-0">
      <HistoryList page={page} />
      <div className={cn("flex min-w-0 flex-1 flex-col", !item && "max-lg:hidden")}>
        <BackBar label="History" onBack={() => page.setSelected(null)} />
        <div className="scroll-quiet min-h-0 flex-1 max-lg:overflow-y-auto">
          {item ? (
            <HistoryDetail key={item.taskId} item={item} />
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-[13px] text-muted-foreground">
              Select a task to see its full activity.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
