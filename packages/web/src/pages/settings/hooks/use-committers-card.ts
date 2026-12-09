import type { Committer, Settings } from "@my-ai-slaves/shared";
import { useState } from "react";
import { api, attempt } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { CommittersPatch } from "../settings.types";
import {
  addCommitter,
  committerFromFields,
  committerValid,
  removeCommitter,
  replaceCommitter,
} from "../committers.utils";

/** Saves only the committer fields, on top of the latest settings (the General card keeps its own draft). */
async function saveCommitters(patch: CommittersPatch): Promise<Settings | undefined> {
  const latest = await attempt(api.getSettings());
  if (!latest) return undefined;
  const { updatedAt: _ignored, ...rest } = latest;
  return attempt(api.putSettings({ ...rest, ...patch }));
}

export interface CommittersCardState {
  data: Settings | undefined;
  name: string;
  setName: (name: string) => void;
  email: string;
  setEmail: (email: string) => void;
  label: string;
  setLabel: (label: string) => void;
  valid: boolean;
  busy: boolean;
  add: () => Promise<void>;
  makeDefault: (id: string) => void;
  edit: (edited: Committer) => Promise<Settings | undefined>;
  remove: (id: string) => Promise<Settings | undefined>;
}

export function useCommittersCard(): CommittersCardState {
  const { data, setData } = useApi<Settings>(() => api.getSettings(), [], "settings");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = committerValid(name, email);

  const save = async (next: CommittersPatch) => {
    setBusy(true);
    const result = await saveCommitters(next);
    setBusy(false);
    if (result) setData(result);
    return result;
  };

  const add = async () => {
    if (!data || !valid) return;
    const committer = committerFromFields(crypto.randomUUID(), { name, email, label });
    const result = await save(addCommitter(data, committer));
    if (result) {
      setName("");
      setEmail("");
      setLabel("");
    }
  };

  return {
    data,
    name,
    setName,
    email,
    setEmail,
    label,
    setLabel,
    valid,
    busy,
    add,
    makeDefault: (id) => {
      if (data) void save({ committers: data.committers, defaultCommitterId: id });
    },
    edit: async (edited) => (data ? save(replaceCommitter(data, edited)) : undefined),
    remove: async (id) => (data ? save(removeCommitter(data, id)) : undefined),
  };
}
