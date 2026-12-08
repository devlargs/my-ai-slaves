import type { RemoteHost, RepoView } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { api, attempt } from "@/lib/api";
import type { RepoWhere } from "../repos.types";

export interface RegisterRepoState {
  where: RepoWhere;
  setWhere: (where: RepoWhere) => void;
  hosts: RemoteHost[] | null;
  host: string | undefined;
  setHost: (host: string) => void;
  /** The picked host's details (its recent VS Code folders). */
  current: RemoteHost | undefined;
  path: string;
  setPath: (path: string) => void;
  browsing: boolean;
  setBrowsing: (browsing: boolean) => void;
  busy: boolean;
  register: (p: string) => Promise<void>;
}

export function useRegisterRepo(onRegistered: (repo: RepoView) => void): RegisterRepoState {
  const [where, setWhere] = useState<RepoWhere>("local");
  const [hosts, setHosts] = useState<RemoteHost[] | null>(null);
  const [host, setHost] = useState<string | undefined>(undefined);
  const [path, setPath] = useState("");
  const [browsing, setBrowsing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (where !== "remote" || hosts) return;
    void attempt(api.getRemoteHosts()).then((list) => {
      setHosts(list ?? []);
      if (list?.[0] && !host) setHost(list[0].host);
    });
  }, [where, hosts, host]);

  const current = hosts?.find((h) => h.host === host);
  const register = async (p: string) => {
    if (!p.trim() || (where === "remote" && !host)) return;
    setBusy(true);
    const repo = await attempt(
      api.registerRepo({ path: p.trim(), host: where === "remote" ? host : null }),
    );
    setBusy(false);
    if (repo) {
      setPath("");
      onRegistered(repo);
    }
  };

  return { where, setWhere, hosts, host, setHost, current, path, setPath, browsing, setBrowsing, busy, register };
}
