import type { ActivityEntry, Attachment } from "@my-ai-slaves/shared";
import { CheckIcon, MinusIcon } from "lucide-react";
import { useState } from "react";
import { AttachmentList } from "@/components/attachments";
import { Linkified } from "@/components/linkified";
import { SkillMark } from "@/components/skill-picker";
import { firstRunSummary } from "../task-detail.utils";
import { PromptLayer } from "./prompt-layer";

type PromptReceivedProps = { entries: ActivityEntry[] | undefined; attachments: Attachment[] };

/**
 * What the CLI actually received: read from the run's "started" activity entry, which records the
 * exact text piped to the CLI. Shows the run that carried the base prompts (the session's first run).
 */
export function PromptReceived({ entries: data, attachments }: PromptReceivedProps) {
  const [open, setOpen] = useState(false);
  const fresh = firstRunSummary(data ?? []);
  if (!data) return null;
  if (!fresh) {
    return (
      <p className="mt-2 text-xs text-muted-foreground">
        Not run yet. Turn on &ldquo;Preview prompt&rdquo; in the composer to see exactly what it will receive.
      </p>
    );
  }
  const has = (name: string) => fresh.included.includes(name);
  const { replies } = fresh;
  const layer = (name: string, label: string) => <PromptLayer name={name} label={label} included={has(name)} />;
  return (
    <div className="mt-2.5 rounded-md border border-rule bg-surface text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-1.5">
        <span className="text-ink-2">
          {fresh.account ?? "The CLI"} received{replies > 0 ? " (first run)" : ""}:
        </span>
        {layer("global", "global base prompt")}
        {fresh.repoPrompts === null ? (
          layer("repo", "repo base prompt")
        ) : has("repo") ? (
          <span className="inline-flex items-center gap-1 text-success-ink">
            <CheckIcon className="size-3" />
            repo:{" "}
            {fresh.repoPrompts}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <MinusIcon className="size-3" />
            repo prompts (none ticked)
          </span>
        )}
        {has("prompts") && (
          <span className="inline-flex items-center gap-1 text-success-ink">
            <CheckIcon className="size-3" />
            saved: {fresh.boundPrompts}
          </span>
        )}
        {layer("message", "your message")}
        {fresh.skills.length > 0 && (
          <span className="inline-flex items-center gap-1 text-success-ink">
            <CheckIcon className="size-3" />
            skill: <SkillMark skills={fresh.skills} />
          </span>
        )}
        {has("repos") && layer("repos", "other repos' paths")}
        {has("attachments") && layer("attachments", "attached files")}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="ml-auto cursor-pointer text-muted-foreground underline-offset-2 hover:text-ink hover:underline"
        >
          {open ? "Hide" : "View exact text"}
        </button>
      </div>
      {open && (
        <pre className="scroll-quiet max-h-64 overflow-auto border-t border-rule bg-paper-2/50 px-3 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-ink-2">
          <Linkified text={fresh.prompt} />
        </pre>
      )}
      {attachments.length > 0 && (
        <div className="border-t border-rule px-2.5 py-2">
          <AttachmentList files={attachments} />
        </div>
      )}
      {replies > 0 && (
        <p className="border-t border-rule px-2.5 py-1.5 text-muted-foreground">
          {replies} repl{replies === 1 ? "y" : "ies"} since then continued the same session, which already has these.
        </p>
      )}
    </div>
  );
}
