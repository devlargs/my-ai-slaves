import type { SshHosts } from "@my-ai-slaves/shared";
import { useState } from "react";
import { api } from "@/lib/api";
import { clearApiCache, useApi } from "@/lib/hooks";
import { errorMessage } from "../settings.utils";

export interface SshHostsCardState {
  data: SshHosts | undefined;
  error: string | null;
  setAlias: (host: string, alias: string | null) => Promise<void>;
}

export function useSshHostsCard(): SshHostsCardState {
  const { data, setData } = useApi<SshHosts>(() => api.getSshHosts(), [], "ssh-hosts");
  const [error, setError] = useState<string | null>(null);

  const setAlias = async (host: string, alias: string | null) => {
    setError(null);
    try {
      setData(await api.setSshHost({ host, alias }));
      clearApiCache();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return { data, error, setAlias };
}
