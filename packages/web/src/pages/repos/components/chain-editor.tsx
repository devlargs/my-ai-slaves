import type { Repo } from "@my-ai-slaves/shared";
import { XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { SortableList } from "@/components/sortable-list";
import { AccountStatusBadge, ProviderLabel } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useStore } from "@/lib/store";
import { RemoteAccountActions } from "./remote-account-actions";
import { RepoSettingRow } from "./repo-setting-row";

interface ChainEditorProps {
  repo: Repo;
  onSave: (chain: string[]) => Promise<unknown>;
}

export function ChainEditor({ repo, onSave }: ChainEditorProps) {
  const accounts = useStore((s) => s.accounts);
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const [chain, setChain] = useState(repo.accountChain);
  useEffect(() => setChain(repo.accountChain), [repo.accountChain]);
  // Only accounts on the repo's own machine can run its tasks.
  const available = accounts.filter((a) => !chain.includes(a.id) && (a.host ?? null) === (repo.host ?? null));

  const save = async (next: string[]) => {
    const previous = chain;
    setChain(next);
    if (!(await onSave(next))) setChain(previous);
  };

  return (
    <RepoSettingRow label="Account chain" hint="The first available account runs the task. Drag to reorder.">
      {chain.length === 0 ? (
        <p className="w-full rounded-lg border border-dashed border-rule-strong p-2.5 text-xs text-muted-foreground">
          No accounts yet. Tasks for this repo can&apos;t run until you add one.
        </p>
      ) : (
        <SortableList
          items={chain}
          getId={(id) => id}
          className="w-full"
          onReorder={(ids) => void save(ids)}
          renderItem={(id, handle) => {
            const account = byId.get(id);
            const position = chain.indexOf(id) + 1;
            return (
              <div className="flex items-center gap-2 rounded-lg border border-rule bg-surface px-2.5 py-2 transition-colors hover:border-rule-strong">
                {handle}
                <span className="w-4 text-center font-mono text-[11px] text-muted-foreground">{position}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{id}</span>
                {account ? (
                  <>
                    <span className="shrink-0 max-sm:hidden">
                      <ProviderLabel provider={account.provider} />
                    </span>
                    <AccountStatusBadge account={account} />
                  </>
                ) : (
                  <Badge variant="destructive">missing</Badge>
                )}
                <Button
                  size="icon-sm"
                  variant="ghost"
                  title="Remove from chain"
                  aria-label={`Remove ${id} from the chain`}
                  onClick={() => void save(chain.filter((c) => c !== id))}
                >
                  <XIcon />
                </Button>
              </div>
            );
          }}
        />
      )}
      {available.length > 0 && (
        <Select
          aria-label="Add account to chain"
          value={undefined}
          placeholder="+ Add account to chain"
          onValueChange={(v) => void save([...chain, v])}
          options={available.map((a) => ({ value: a.id, label: a.label }))}
        />
      )}
      {repo.host ? (
        <RemoteAccountActions repo={repo} chain={chain} onAdded={(id) => void save([...chain, id])} />
      ) : (
        accounts.every((a) => a.host) && (
          <p className="text-xs text-muted-foreground">
            Add accounts on the{" "}
            <a href="#/settings" className="text-signal-ink hover:underline">
              Settings
            </a>{" "}
            page first.
          </p>
        )
      )}
    </RepoSettingRow>
  );
}
