import { ActivityIcon, FileDiffIcon, HistoryIcon } from "lucide-react";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

type TaskTabsListProps = { className: string; readOnly: boolean; reviewable: boolean };

/** Live, Diff (not for read-only runs; enabled once there is something to review) and History. */
export function TaskTabsList({ className, readOnly, reviewable }: TaskTabsListProps) {
  return (
    <TabsList className={className}>
      <TabsTrigger value="live">
        <ActivityIcon /> Live
      </TabsTrigger>
      {!readOnly && (
        <TabsTrigger value="diff" disabled={!reviewable}>
          <FileDiffIcon /> Diff
        </TabsTrigger>
      )}
      <TabsTrigger value="history">
        <HistoryIcon /> History
      </TabsTrigger>
    </TabsList>
  );
}
