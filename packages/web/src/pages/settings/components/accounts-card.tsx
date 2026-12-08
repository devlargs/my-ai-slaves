import { LoginDialog } from "@/components/login-dialog";
import { SortableList } from "@/components/sortable-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAccountsCard } from "../hooks/use-accounts-card";
import { AccountRow } from "./account-row";
import { NewAccountForm } from "./new-account-form";

export function AccountsCard() {
  const state = useAccountsCard();
  const { accounts, shown, unusedCount, showUnused, toggleUnused, loginFor, setLoginFor, closeLogin, reorder } = state;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Subscription accounts</CardTitle>
        <span className="text-xs text-muted-foreground">Order here pre-fills new repos&apos; account chains</span>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {accounts.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">No accounts yet. Add one below and log in.</p>
        ) : (
          <SortableList
            items={shown}
            getId={(a) => a.id}
            onReorder={(ids) => void reorder(ids)}
            renderItem={(account, handle) => (
              <AccountRow account={account} handle={handle} onLogin={() => setLoginFor(account.id)} />
            )}
          />
        )}
        {unusedCount > 0 && (
          <Button variant="ghost" size="sm" className="self-start" onClick={toggleUnused}>
            {showUnused ? "Hide unused" : `Show ${unusedCount} not used by any repo`}
          </Button>
        )}

        <NewAccountForm form={state} />
      </CardContent>
      <LoginDialog
        accountId={loginFor}
        open={loginFor !== null}
        onOpenChange={(open) => {
          if (!open) closeLogin();
        }}
      />
    </Card>
  );
}
