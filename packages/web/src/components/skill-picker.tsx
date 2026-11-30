import { type RepoSkill, skillRefs, toggleSkillRef } from "@my-ai-slaves/shared";
import { CheckIcon, SparklesIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Last list per repo, so reopening the composer shows it at once (refreshed when the picker opens). */
const cache = new Map<string, RepoSkill[]>();

/**
 * A repo's own Claude Code skills and custom commands (`.claude/skills`, `.claude/commands`), and the
 * ones the message being written invokes. A skill is invoked by writing `/<name>` in the message
 * (Claude Code expands it there), so the text stays the one thing sent: picking one only types it.
 */
export function useRepoSkills(repoId: string | undefined) {
  const [skills, setSkills] = useState<RepoSkill[]>(() => (repoId ? (cache.get(repoId) ?? []) : []));
  const [loaded, setLoaded] = useState(() => Boolean(repoId && cache.has(repoId)));
  const current = useRef(repoId);
  current.current = repoId;
  const reload = useCallback(async () => {
    const id = current.current;
    if (!id) return;
    const result = await api.getRepoSkills(id).catch(() => null);
    if (current.current !== id) return;
    const list = result?.skills ?? cache.get(id) ?? [];
    cache.set(id, list);
    setSkills(list);
    setLoaded(true);
  }, []);
  useEffect(() => {
    setSkills(repoId ? (cache.get(repoId) ?? []) : []);
    setLoaded(Boolean(repoId && cache.has(repoId)));
    void reload();
  }, [repoId, reload]);
  return { skills, loaded, reload };
}

/**
 * The skills the message box's text invokes, kept in state only when that list changes (typing
 * doesn't re-render the composer). Call `track` with the text on every change.
 */
export function useSkillRefs(skills: RepoSkill[], inputRef: React.RefObject<HTMLTextAreaElement | null>) {
  const [refs, setRefs] = useState<string[]>([]);
  const names = useRef<string[]>([]);
  names.current = skills.map((s) => s.name);
  const track = useCallback((text: string) => {
    const next = skillRefs(text, names.current);
    setRefs((prev) => (prev.join("\n") === next.join("\n") ? prev : next));
  }, []);
  // The list arrived (or changed): the restored draft may already invoke some.
  // biome-ignore lint/correctness/useExhaustiveDependencies: recomputed when the repo's skills change
  useEffect(() => track(inputRef.current?.value ?? ""), [skills, track]);
  /** Types `/<name> ` at the start of the message, or takes it out. */
  const toggle = useCallback(
    (name: string) => {
      const box = inputRef.current;
      if (!box) return;
      box.value = toggleSkillRef(box.value, name);
      // Fires the box's own input handler: the draft is saved and the composer sees the change.
      box.dispatchEvent(new Event("input", { bubbles: true }));
      box.focus();
      const end = box.value.length;
      box.setSelectionRange(end, end);
    },
    [inputRef],
  );
  return { refs, track, toggle };
}

/** Toolbar button + popover listing the repo's skills and commands; a click writes `/<name>` in the message. */
export function SkillPicker({
  skills,
  loaded,
  used,
  onToggle,
  onOpen,
}: {
  skills: RepoSkill[];
  loaded: boolean;
  used: string[];
  onToggle: (name: string) => void;
  onOpen: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) onOpen();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className={cn("gap-1 px-2", used.length > 0 && "text-signal-ink")}
          title="Use one of this repo's Claude Code skills or commands"
          aria-label="Skills"
        >
          <SparklesIcon />
          Skills
          {used.length > 0 && <span className="num rounded-full bg-signal px-1.5 text-[10px] leading-4 text-on-signal">{used.length}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top">
        <div className="flex items-center justify-between px-3 pt-2 pb-1">
          <span className="label-mono truncate">Repo skills &amp; commands</span>
        </div>
        <div className="scroll-quiet max-h-80 overflow-auto">
          {skills.length === 0 ? (
            <p className="px-3 pb-3 text-[13px] leading-relaxed text-muted-foreground">
              {loaded ? (
                <>
                  None in this repo. Add them under <code className="font-mono text-[12px]">.claude/skills/</code> or{" "}
                  <code className="font-mono text-[12px]">.claude/commands/</code>.
                </>
              ) : (
                "Loading…"
              )}
            </p>
          ) : (
            <ul className="p-1 pt-0" role="listbox" aria-multiselectable aria-label="Repo skills and commands">
              {skills.map((s) => {
                const on = used.includes(s.name);
                return (
                  <li key={s.name}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={on}
                      onClick={() => onToggle(s.name)}
                      className="flex w-full cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
                          on ? "border-ink bg-ink text-paper" : "border-rule-strong bg-surface",
                        )}
                        aria-hidden
                      >
                        {on && <CheckIcon className="size-3" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate font-mono text-[12px] font-medium text-ink">/{s.name}</span>
                          {s.argumentHint && <span className="truncate font-mono text-[11px] text-muted-foreground">{s.argumentHint}</span>}
                          <span className="label-mono ml-auto shrink-0 text-[10px] text-muted-foreground">{s.kind}</span>
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground" title={s.description}>
                          {s.description || "(no description)"}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <p className="border-t border-rule px-3 py-2 text-[11px] leading-snug text-muted-foreground">
          Writes <code className="font-mono">/name</code> in your message; Claude Code runs it from there. Cursor ignores it.
        </p>
      </PopoverContent>
    </Popover>
  );
}

/** The indicator: the skills the message invokes, as chips (× takes `/<name>` out of the text). */
export function SkillChips({ refs, skills, onRemove }: { refs: string[]; skills: RepoSkill[]; onRemove: (name: string) => void }) {
  if (refs.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Skills this message uses">
      {refs.map((name) => (
        <li
          key={name}
          className="flex h-6 items-center gap-1 rounded-full border border-signal/40 bg-signal-soft pr-0.5 pl-2.5 font-mono text-[11px] font-medium text-signal-ink"
          title={`Uses the ${skills.find((s) => s.name === name)?.kind ?? "skill"} /${name}: ${skills.find((s) => s.name === name)?.description ?? ""}`}
        >
          <SparklesIcon className="size-3" />/{name}
          <button
            type="button"
            aria-label={`Don't use /${name}`}
            onClick={() => onRemove(name)}
            className="flex size-5 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-signal/20"
          >
            <XIcon className="size-3" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** A small read-only "skill: /a, /b" mark for a queued task, a run's received line or its live output. */
export function SkillMark({ skills, className }: { skills: string[] | undefined; className?: string }) {
  if (!skills?.length) return null;
  const list = skills.map((s) => `/${s}`).join(", ");
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1 text-signal-ink", className)} title={`Uses ${list}`}>
      <SparklesIcon className="size-3 shrink-0" />
      <span className="truncate">{list}</span>
    </span>
  );
}
