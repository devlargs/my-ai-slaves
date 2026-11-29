import { formatLocalIso, SettingsFile, type UpdateSettingsRequest } from "@my-ai-slaves/shared";
import type { DataStores } from "../storage/data-stores";
import { badRequest } from "./common";

/**
 * Saves Settings (the Settings page's PUT and cloud sync's pulls both come here): validated by the
 * file's schema, committer ids checked, and a default committer that was deleted falls back to git config.
 */
export async function saveSettings(stores: DataStores, input: UpdateSettingsRequest): Promise<SettingsFile> {
  const body = SettingsFile.omit({ updatedAt: true }).parse(input);
  const ids = body.committers.map((c) => c.id);
  if (new Set(ids).size !== ids.length) throw badRequest("Two committers share an id.");
  if (!ids.includes(body.defaultCommitterId ?? "")) body.defaultCommitterId = null;
  return stores.settings.update(() => ({ ...body, updatedAt: formatLocalIso() }));
}
