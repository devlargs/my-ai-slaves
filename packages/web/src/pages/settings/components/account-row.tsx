import type { AccountView } from "@my-ai-slaves/shared";
import { LogInIcon, RefreshCwIcon, ServerIcon, TimerResetIcon, Trash2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { ConfirmButton } from "@/components/confirm-dialog";
import { AccountStatusBadge, ProviderLabel } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UsageLimitBars } from "@/components/usage-limits";
import { useAccountRow } from "../hooks/use-account-row";
import { needsLogin, showsUsageBars } from "../settings.utils";
import { DeleteAccountNote } from "./delete-account-note";

interface AccountRowProps {
  account: AccountView;
  handle: ReactNode;
  onLogin: () => void;
}

export function AccountRow({ account, handle, onLogin }: AccountRowProps) {
  const { checking, check, clearLimit, remove } = useAccountRow(account);
  const loggedOut = needsLogin(account);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-rule bg-surface px-2.5 py-2 transition-colors hover:border-rule-strong">
      {handle}
      <div className="min-w-0 flex-1 basis-40">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{account.label}</span>
          <ProviderLabel provider={account.provider} />
          {account.host && (
            <Badge variant="outline" className="gap-1 font-mono" title={`Runs on ${account.host} over SSH, with that server's login`}>
              <ServerIcon className="size-3" />
              {account.host}
            </Badge>
          )}
          <AccountStatusBadge account={account} />
        </div>
        {account.email && account.status !== "logged-out" && (
          <div className="truncate text-[11px] text-muted-foreground">
            {account.email}
            {account.plan ? ` · ${account.plan}` : ""}
          </div>
        )}
        {account.blocked && (
          <div className="text-[11px] text-warning-ink">{account.blocked}</div>
        )}
        {account.lastLimitReason && (
          <div className="truncate text-[11px] text-muted-foreground" title={account.lastLimitReason}>
            Last limit: {account.lastLimitReason}
          </div>
        )}
      </div>
      {/* One group: in a narrow window the actions move below the account together. */}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
      {!account.blocked && (
        <Button size="sm" variant={loggedOut ? "default" : "outline"} onClick={onLogin}>
          <LogInIcon /> {loggedOut ? "Log in" : "Log in again"}
        </Button>
      )}
      <Button size="sm" variant="ghost" disabled={checking} onClick={check}>
        <RefreshCwIcon className={checking ? "animate-spin" : undefined} /> Check
      </Button>
      {account.status === "limited" && (
        <Button size="sm" variant="ghost" onClick={clearLimit}>
          <TimerResetIcon /> Clear limit
        </Button>
      )}
      <ConfirmButton
        size="icon-sm"
        variant="ghost"
        className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
        aria-label={`Delete ${account.label}`}
        title={`Delete ${account.label}?`}
        description={<DeleteAccountNote account={account} />}
        confirmLabel="Delete account"
        onConfirm={remove}
      >
        <Trash2Icon />
      </ConfirmButton>
      </div>
      {showsUsageBars(account) && account.usageLimits && (
        <div className="basis-full">
          <UsageLimitBars limits={account.usageLimits} />
        </div>
      )}
    </div>
  );
}
