import { CloudSyncCard } from "@/components/cloud-sync";
import { PageHeader } from "@/components/page-header";
import { pageColumn } from "@/lib/page-column";

/** Your cloud account: sign in to sync settings between computers, and the machines seen. */
export function AccountPage() {
  return (
    <div className={pageColumn}>
      <PageHeader title="Account" description="Sign in to keep your settings the same on every computer." />
      <CloudSyncCard />
    </div>
  );
}
