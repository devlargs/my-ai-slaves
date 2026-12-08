import type { CloudStatus } from "@my-ai-slaves/shared";
import { useEffect } from "react";
import { errorText } from "@/components/cloud-sync/cloud-sync.utils";
import { api } from "@/lib/api";
import { setCloudStatus, useStore } from "@/lib/store";

/** The cloud sync status from the store. */
export function useCloud(): CloudStatus | null {
  const cloud = useStore((s) => s.cloud);
  // The socket sends it on connect; fetch once too, so the card never waits on it.
  useEffect(() => {
    if (!cloud) void api.cloudStatus().then(setCloudStatus).catch(() => {});
  }, [cloud]);
  return cloud;
}

/** Runs a cloud request; its result is the new status. Returns the error message, if any. */
export async function runCloud(call: () => Promise<CloudStatus>): Promise<string | null> {
  try {
    setCloudStatus(await call());
    return null;
  } catch (error) {
    return errorText(error);
  }
}
