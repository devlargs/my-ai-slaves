import { PROVIDER_SHORT_NAMES, type Repo } from "@my-ai-slaves/shared";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { thisMachine } from "@/lib/machine";
import { useRemoteAccountActions } from "./use-remote-account-actions";

interface RemoteAccountActionsProps {
  repo: Repo;
  chain: string[];
  onAdded: (accountId: string) => void;
}

/**
 * A remote repo can only use accounts that run on its host. Offer to create them right here:
 * they use the login that's already on the server, so there's nothing else to set up.
 */
export function RemoteAccountActions({ repo, chain, onAdded }: RemoteAccountActionsProps) {
  const { host, onHost, missing, busy, add } = useRemoteAccountActions(repo, onAdded);

  if (missing.length === 0 && onHost.every((a) => chain.includes(a.id))) return null;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-rule-strong p-2.5">
      {onHost.length === 0 && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Tasks for this repo run on <code className="font-mono text-ink-2">{host}</code>, so they need an account that
          runs there. Your accounts on {thisMachine} can&apos;t be used. It uses the Claude / Cursor / Gemini login that&apos;s already
          on the server.
        </p>
      )}
      {missing.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {missing.map((provider) => (
            <Button key={provider} size="sm" variant="outline" disabled={busy !== null} onClick={() => void add(provider)}>
              {busy === provider ? <Loader2Icon className="animate-spin" /> : <PlusIcon />}
              {PROVIDER_SHORT_NAMES[provider]} on {host}
            </Button>
          ))}
        </div>
      )}
      {missing.includes("cursor-agent") && (
        <p className="text-[11px] text-muted-foreground">
          Cursor on a server needs a recent <code className="font-mono">cursor-agent</code> (run{" "}
          <code className="font-mono">cursor-agent update</code> there).
        </p>
      )}
    </div>
  );
}
