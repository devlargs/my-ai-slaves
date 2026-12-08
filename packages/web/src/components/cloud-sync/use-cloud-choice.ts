import type { CloudChoice, CloudStatus } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { runCloud } from "@/components/cloud-sync/use-cloud";
import { api } from "@/lib/api";

export interface CloudChoiceModel {
  busy: CloudChoice | null;
  error: string | null;
  dismissed: boolean;
  setDismissed: (dismissed: boolean) => void;
  open: boolean;
  pick: (choice: CloudChoice) => Promise<void>;
}

/** The first sign-in's "both have settings" choice: open until picked or closed. */
export function useCloudChoice(cloud: CloudStatus): CloudChoiceModel {
  const [busy, setBusy] = useState<CloudChoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const open = cloud.state === "needs-choice" && !dismissed;
  useEffect(() => {
    if (cloud.state !== "needs-choice") setDismissed(false);
  }, [cloud.state]);
  const pick = async (choice: CloudChoice) => {
    setBusy(choice);
    setError(await runCloud(() => api.cloudChoose(choice)));
    setBusy(null);
  };
  return { busy, error, dismissed, setDismissed, open, pick };
}
