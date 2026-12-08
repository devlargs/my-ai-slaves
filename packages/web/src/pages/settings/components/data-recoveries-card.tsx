import type { DataFileRecovery } from "@my-ai-slaves/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fileName, onlyBackups, recoveryDetail } from "../settings.utils";

/** Data files repaired on startup (only when there are some). */
export function DataRecoveriesCard() {
  const { data } = useApi<DataFileRecovery[]>(() => api.getDataRecoveries(), [], "data-recoveries");
  if (!data || data.length === 0) return null;
  const backups = onlyBackups(data);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{backups ? "Data file backups" : "Repaired data files"}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-xs text-muted-foreground">
          {backups
            ? "Copies made before the first cloud sync on this machine. To go back, quit the app and rename a copy back over its file."
            : "These files didn't match what this version expects when the app started. The original of each was moved to the backup shown; to restore one, quit the app, fix the backup and rename it back."}
        </p>
        {data.map((r) => (
          <div key={`${r.file}:${r.backup}`} className="flex flex-col gap-1">
            <span className="text-[13px] font-medium">
              {fileName(r.file)}{" "}
              <span className="font-normal text-muted-foreground">{recoveryDetail(r)}</span>
            </span>
            <span className="text-xs text-muted-foreground">{r.reason}</span>
            <code className="truncate rounded-md border border-rule bg-paper-2 px-2.5 py-1.5 font-mono text-xs" title={r.backup}>
              {r.backup}
            </code>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
