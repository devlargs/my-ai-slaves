import type { Repo } from "@my-ai-slaves/shared";
import { PlusIcon, TagIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { LabelColorPicker, labelColorAttr } from "@/components/label-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useLabelColor } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { SUGGESTED_LABELS } from "../repos.types";
import { hasLabel, normalizeLabel } from "../repos.utils";

interface LabelsEditorProps {
  repo: Repo;
  allLabels: string[];
  onSave: (labels: string[]) => Promise<unknown>;
}

/** Add / remove a repo's labels. Saves on every change; suggests labels other repos already use. */
export function LabelsEditor({ repo, allLabels, onSave }: LabelsEditorProps) {
  const [draft, setDraft] = useState("");
  const colorOf = useLabelColor();
  const has = (label: string) => hasLabel(repo.labels, label);
  const suggestions = (allLabels.length ? allLabels : SUGGESTED_LABELS).filter((l) => !has(l));
  const add = async (raw: string) => {
    const label = normalizeLabel(raw);
    if (!label || has(label)) return setDraft("");
    // Reuse the spelling other repos already have, so "company" and "Company" stay one label.
    const existing = allLabels.find((l) => l.toLowerCase() === label.toLowerCase());
    if (await onSave([...repo.labels, existing ?? label])) setDraft("");
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`labels-${repo.id}`}>Labels</Label>
      {repo.labels.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {repo.labels.map((label) => (
            <Badge
              key={label}
              variant="default"
              className="label-tint gap-0.5 pr-1 pl-0"
              {...labelColorAttr(colorOf(label))}
            >
              <LabelColorPicker label={label} color={colorOf(label)}>
                <button
                  type="button"
                  aria-label={`Change colour of label ${label}`}
                  title="Change colour"
                  className="-my-0.5 flex h-5 cursor-pointer items-center gap-1 rounded-full pr-0.5 pl-2 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
                >
                  <TagIcon className={cn("size-3", colorOf(label) === "gray" ? "text-muted-foreground" : "opacity-80")} />
                  {label}
                </button>
              </LabelColorPicker>
              <button
                type="button"
                aria-label={`Remove label ${label}`}
                onClick={() => void onSave(repo.labels.filter((l) => l !== label))}
                className="flex size-4 cursor-pointer items-center justify-center rounded-full opacity-70 transition-colors hover:bg-paper hover:text-ink hover:opacity-100"
              >
                <XIcon className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add(draft);
        }}
      >
        <Input
          id={`labels-${repo.id}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add a label, e.g. Personal or Company"
          maxLength={40}
        />
        <Button type="submit" variant="outline" disabled={!draft.trim()}>
          <PlusIcon /> Add
        </Button>
      </form>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-muted-foreground">Quick add:</span>
          {suggestions.map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => void add(label)}
              className="flex h-5 cursor-pointer items-center gap-1 rounded-full border border-dashed border-rule-strong px-2 text-[11px] text-ink-2 transition-colors hover:border-ink hover:text-ink"
            >
              <PlusIcon className="size-3" />
              {label}
            </button>
          ))}
        </div>
      )}
      <span className="text-[11px] text-muted-foreground">
        Only for keeping track here (filter the list above); never sent to the agent. Click a label to pick its colour.
      </span>
    </div>
  );
}
