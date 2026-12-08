import type { Visibility } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { clearApiCache, refreshRepoNames } from "@/lib/hooks";
import type { HidePlatform } from "../settings.types";
import { errorMessage } from "../settings.utils";

export interface SecurityCardState {
  open: boolean;
  toggle: () => void;
  data: Visibility | null;
  error: string | null;
  setShown: (kind: "repo" | "account", id: string, shown: boolean, platform?: HidePlatform) => Promise<void>;
}

export function useSecurityCard(): SecurityCardState {
  // Closed on every visit, and the full lists are only asked for once it is opened: scrolling past
  // it (say, while sharing your screen) shows the title and nothing else.
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Visibility | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setData(null);
      return;
    }
    let stale = false;
    api.getVisibility().then(
      (v) => !stale && setData(v),
      (e: unknown) => !stale && setError(errorMessage(e)),
    );
    return () => {
      stale = true;
    };
  }, [open]);

  const setShown = async (kind: "repo" | "account", id: string, shown: boolean, platform?: HidePlatform) => {
    setError(null);
    try {
      setData(await api.setVisibility({ kind, id, hidden: !shown, ...(platform ? { platform } : {}) }));
      // Pages remember what they last showed: forget it, so a hidden repo doesn't flash on the next visit.
      clearApiCache();
      void refreshRepoNames();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return { open, toggle: () => setOpen((v) => !v), data, error, setShown };
}
