import type { CloudStatus } from "@my-ai-slaves/shared";
import { type FormEvent, useEffect, useState } from "react";
import { BLANK_CONFIG, type ConfigDraft, type ConfigKey } from "@/components/cloud-sync/cloud-sync.types";
import { configComplete, configDirty } from "@/components/cloud-sync/cloud-sync.utils";
import { runCloud } from "@/components/cloud-sync/use-cloud";
import { api } from "@/lib/api";

export interface FirebaseConfigModel {
  draft: ConfigDraft;
  setField: (key: ConfigKey, value: string) => void;
  busy: boolean;
  error: string | null;
  dirty: boolean;
  complete: boolean;
  save: (e: FormEvent) => Promise<void>;
}

/** The Firebase web config form: a draft of the saved config, and saving it. */
export function useFirebaseConfig(cloud: CloudStatus): FirebaseConfigModel {
  const [draft, setDraft] = useState<ConfigDraft>(cloud.config ?? { ...BLANK_CONFIG });
  useEffect(() => setDraft(cloud.config ?? { ...BLANK_CONFIG }), [cloud.config]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(await runCloud(() => api.cloudConfig(draft)));
    setBusy(false);
  };
  return {
    draft,
    setField: (key, value) => setDraft({ ...draft, [key]: value }),
    busy,
    error,
    dirty: configDirty(draft, cloud.config),
    complete: configComplete(draft),
    save,
  };
}
