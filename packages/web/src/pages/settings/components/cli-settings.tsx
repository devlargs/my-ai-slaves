import type { GeneralSettingsState } from "../hooks/use-general-settings";
import { CLAUDE_PERMISSION_OPTIONS, CURSOR_PERMISSION_OPTIONS, GEMINI_PERMISSION_OPTIONS } from "../settings.types";
import type { ClaudeSettings, CursorSettings, GeminiSettings } from "../settings.types";
import { CliFieldset } from "./cli-fieldset";

interface CliSettingsProps {
  claude: ClaudeSettings;
  cursor: CursorSettings;
  gemini: GeminiSettings;
  state: Pick<GeneralSettingsState, "hasClaude" | "hasCursorAccount" | "hasGemini" | "setClaude" | "setCursor" | "setGemini">;
}

/** A fieldset per CLI that has a subscription (Settings → Subscription accounts). */
export function CliSettings({ claude, cursor, gemini, state }: CliSettingsProps) {
  const { hasClaude, hasCursorAccount, hasGemini, setClaude, setCursor, setGemini } = state;
  if (!(hasClaude || hasCursorAccount || hasGemini)) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {hasClaude && (
        <CliFieldset
          legend="Claude Code"
          settings={claude}
          modelPlaceholder="CLI default"
          permissionOptions={CLAUDE_PERMISSION_OPTIONS}
          onChange={setClaude}
        />
      )}
      {hasCursorAccount && (
        <CliFieldset
          legend="Cursor Agent"
          settings={cursor}
          modelPlaceholder="CLI default"
          permissionOptions={CURSOR_PERMISSION_OPTIONS}
          onChange={setCursor}
        />
      )}
      {hasGemini && (
        <CliFieldset
          legend="Gemini (Antigravity)"
          settings={gemini}
          modelPlaceholder="CLI default (agy models lists them)"
          permissionOptions={GEMINI_PERMISSION_OPTIONS}
          onChange={setGemini}
        />
      )}
    </div>
  );
}
