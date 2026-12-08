import { ServerIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { thisMachine } from "@/lib/machine";
import { useSshHostsCard } from "../hooks/use-ssh-hosts-card";
import { SAME_HOST } from "../settings.types";
import { sshAliasFromValue, sshHostMissing, sshHostOptions } from "../settings.utils";

/** What a saved SSH host is called on this computer. */
export function SshHostsCard() {
  const { data, error, setAlias } = useSshHostsCard();
  // Only shown once a repo or subscription runs over SSH.
  if (!data || data.hosts.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>SSH hosts on {thisMachine}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-xs text-muted-foreground">
          A repo or subscription keeps the SSH host name it was added with, from that computer's ~/.ssh/config. If{" "}
          {thisMachine} knows the same server by another name, pick it here. Only this computer uses it; nothing else
          changes.
        </p>
        {error && <p className="text-xs text-danger-ink">{error}</p>}
        <div className="flex flex-col gap-3">
          {data.hosts.map((h) => (
            <div key={h.host} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <div className="flex min-w-0 flex-1 basis-48 flex-col">
                <span className="flex items-center gap-1.5 font-mono text-[13px]">
                  <ServerIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{h.host}</span>
                </span>
                <span className="truncate text-[11px] text-muted-foreground" title={h.usedBy.join(", ")}>
                  {h.usedBy.join(", ")}
                </span>
                {sshHostMissing(h) && (
                  <span className="text-[11px] text-danger-ink">Not a host in this computer's ~/.ssh/config: pick its name here.</span>
                )}
              </div>
              <Select
                aria-label={`SSH host for ${h.host} on ${thisMachine}`}
                className="w-full sm:w-72"
                value={h.alias ?? SAME_HOST}
                onValueChange={(v) => void setAlias(h.host, sshAliasFromValue(v))}
                options={sshHostOptions(h, data.local)}
              />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
