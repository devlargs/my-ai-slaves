import { PageHeader } from "@/components/page-header";
import { pageColumn } from "@/lib/page-column";
import { AccountsCard } from "./components/accounts-card";
import { CommittersCard } from "./components/committers-card";
import { DataRecoveriesCard } from "./components/data-recoveries-card";
import { DesktopCard } from "./components/desktop-card";
import { GeneralSettingsCard } from "./components/general-settings-card";
import { SecurityCard } from "./components/security-card";
import { SshHostsCard } from "./components/ssh-hosts-card";

export function SettingsPage() {
  return (
    <div className={pageColumn}>
      <PageHeader
        title="Settings"
        description="Log in your Claude, Cursor and Gemini accounts, and set what every task starts with."
      />
      <AccountsCard />
      <CommittersCard />
      <SshHostsCard />
      <GeneralSettingsCard />
      <DesktopCard />
      <SecurityCard />
      <DataRecoveriesCard />
    </div>
  );
}
