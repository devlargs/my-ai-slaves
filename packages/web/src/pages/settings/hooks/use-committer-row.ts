import type { Committer } from "@my-ai-slaves/shared";
import type { FormEvent } from "react";
import { useState } from "react";
import { committerDirty, committerFromFields, committerValid } from "../committers.utils";

export interface CommitterRowState {
  editing: boolean;
  startEditing: () => void;
  name: string;
  setName: (name: string) => void;
  email: string;
  setEmail: (email: string) => void;
  label: string;
  setLabel: (label: string) => void;
  valid: boolean;
  submit: (e: FormEvent) => Promise<void>;
  cancel: () => void;
}

export function useCommitterRow(committer: Committer, onEdit: (edited: Committer) => Promise<unknown>): CommitterRowState {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(committer.name);
  const [email, setEmail] = useState(committer.email);
  const [label, setLabel] = useState(committer.label ?? "");
  const valid = committerValid(name, email);
  const dirty = committerDirty(committer, { name, email, label });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    if (!dirty || (await onEdit({ ...committer, ...committerFromFields(committer.id, { name, email, label }) }))) setEditing(false);
  };

  const cancel = () => {
    setName(committer.name);
    setEmail(committer.email);
    setLabel(committer.label ?? "");
    setEditing(false);
  };

  return {
    editing,
    startEditing: () => setEditing(true),
    name,
    setName,
    email,
    setEmail,
    label,
    setLabel,
    valid,
    submit,
    cancel,
  };
}
