import type { Committer } from "@my-ai-slaves/shared";
import { type CommittersPatch, EMAIL_RE } from "./settings.types";

// ── Committers ──────────────────────────────────────────────────────────────

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

export function committerValid(name: string, email: string): boolean {
  return name.trim() !== "" && isValidEmail(email);
}

export interface CommitterFields {
  name: string;
  email: string;
  label: string;
}

/** The committer as saved from the form fields (trimmed; a blank label is none). */
export function committerFromFields(id: string, fields: CommitterFields): Committer {
  return { id, name: fields.name.trim(), email: fields.email.trim(), label: fields.label.trim() || null };
}

export function committerDirty(committer: Committer, fields: CommitterFields): boolean {
  return (
    fields.name.trim() !== committer.name ||
    fields.email.trim() !== committer.email ||
    (fields.label.trim() || null) !== committer.label
  );
}

/** Adds a committer; the first one becomes the default, so it applies right away. */
export function addCommitter(current: CommittersPatch, committer: Committer): CommittersPatch {
  return {
    committers: [...current.committers, committer],
    defaultCommitterId: current.defaultCommitterId ?? committer.id,
  };
}

export function replaceCommitter(current: CommittersPatch, edited: Committer): CommittersPatch {
  return {
    committers: current.committers.map((x) => (x.id === edited.id ? edited : x)),
    defaultCommitterId: current.defaultCommitterId,
  };
}

export function removeCommitter(current: CommittersPatch, id: string): CommittersPatch {
  return {
    committers: current.committers.filter((x) => x.id !== id),
    defaultCommitterId: current.defaultCommitterId === id ? null : current.defaultCommitterId,
  };
}
