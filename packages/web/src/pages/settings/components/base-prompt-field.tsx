import { FullscreenButton, FullscreenEditor } from "@/components/fullscreen-editor";
import { Label, Textarea } from "@/components/ui/input";
import { BASE_PROMPT_PLACEHOLDER } from "../settings.types";

interface BasePromptFieldProps {
  value: string;
  onChange: (basePrompt: string) => void;
  fullscreen: boolean;
  onFullscreenChange: (open: boolean) => void;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
}

/** The global base prompt, with its fullscreen editor. */
export function BasePromptField({ value, onChange, fullscreen, onFullscreenChange, dirty, saving, onSave }: BasePromptFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <Label htmlFor="global-base">Global base prompt</Label>
        <span className="ml-auto">
          <FullscreenButton onClick={() => onFullscreenChange(true)} />
        </span>
      </div>
      <FullscreenEditor
        open={fullscreen}
        onOpenChange={onFullscreenChange}
        title="Global base prompt"
        note="Stored in .data/settings.json"
        value={value}
        onChange={onChange}
        placeholder={BASE_PROMPT_PLACEHOLDER}
        dirty={dirty}
        saving={saving}
        onSave={onSave}
      />
      <Textarea
        id="global-base"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={BASE_PROMPT_PLACEHOLDER}
        className="min-h-32 font-mono text-xs"
      />
    </div>
  );
}
