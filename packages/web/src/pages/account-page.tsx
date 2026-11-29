import { CloudSyncCard } from "@/components/cloud-sync";
import { PageHeader } from "@/components/page-header";

/** Your cloud account: sign in to sync settings between computers, and the machines seen. */
export function AccountPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-5 lg:px-8 lg:py-8">
      <PageHeader title="Account" description="Sign in to keep your settings the same on every computer." />
      <CloudSyncCard />
    </div>
  );
}
