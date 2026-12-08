import { antigravitySettings, type Settings, type UpdateSettingsRequest } from "@my-ai-slaves/shared";
import { useEffect, useRef, useState } from "react";
import { api, attempt } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { useStore } from "@/lib/store";
import type { ClaudeSettings, CursorSettings, GeminiSettings } from "../settings.types";
import { generalDirty, nextDraft } from "../settings.utils";

export interface GeneralSettingsState {
  data: Settings | undefined;
  draft: UpdateSettingsRequest | null;
  dirty: boolean;
  busy: boolean;
  fullscreen: boolean;
  setFullscreen: (open: boolean) => void;
  hasClaude: boolean;
  hasCursorAccount: boolean;
  hasGemini: boolean;
  set: (patch: Partial<UpdateSettingsRequest>) => void;
  setClaude: (patch: Partial<ClaudeSettings>) => void;
  setCursor: (patch: Partial<CursorSettings>) => void;
  setGemini: (patch: Partial<GeminiSettings>) => void;
  save: () => Promise<void>;
}

export function useGeneralSettings(): GeneralSettingsState {
  const { data, setData } = useApi<Settings>(() => api.getSettings(), [], "settings");
  const [draft, setDraft] = useState<UpdateSettingsRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  // A CLI's settings only show once there's a subscription for it (Settings → Subscription accounts).
  const accounts = useStore((s) => s.accounts);
  const hasClaude = accounts.some((a) => a.provider === "claude-code");
  const hasCursorAccount = accounts.some((a) => a.provider === "cursor-agent");
  const hasGemini = accounts.some((a) => a.provider === "antigravity");

  // Settings pulled from another machine (cloud sync) show at once, unless you have unsaved edits
  // here: those stay (e.g. made before this machine got locked, still there after Take over here).
  const shown = useRef<Settings | null>(null);
  useEffect(() => {
    if (!data) return;
    const before = shown.current;
    shown.current = data;
    setDraft((current) => nextDraft(current, before, data));
  }, [data]);

  const dirty = data && draft ? generalDirty(data, draft) : false;

  const set = (patch: Partial<UpdateSettingsRequest>) => {
    if (draft) setDraft({ ...draft, ...patch });
  };
  const setClaude = (patch: Partial<ClaudeSettings>) => {
    if (draft) set({ providers: { ...draft.providers, "claude-code": { ...draft.providers["claude-code"], ...patch } } });
  };
  const setCursor = (patch: Partial<CursorSettings>) => {
    if (draft) set({ providers: { ...draft.providers, "cursor-agent": { ...draft.providers["cursor-agent"], ...patch } } });
  };
  // Saved only once edited here (older settings files have none).
  const setGemini = (patch: Partial<GeminiSettings>) => {
    if (draft) set({ providers: { ...draft.providers, antigravity: { ...antigravitySettings(draft), ...patch } } });
  };

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    // Keep whatever the Committers card saved since this card loaded.
    const latest = await attempt(api.getSettings());
    if (!latest) {
      setBusy(false);
      return;
    }
    const result = await attempt(
      api.putSettings({
        ...draft,
        committers: latest.committers,
        defaultCommitterId: latest.defaultCommitterId,
      }),
    );
    setBusy(false);
    if (result) setData(result);
  };

  return {
    data,
    draft,
    dirty,
    busy,
    fullscreen,
    setFullscreen,
    hasClaude,
    hasCursorAccount,
    hasGemini,
    set,
    setClaude,
    setCursor,
    setGemini,
    save,
  };
}
