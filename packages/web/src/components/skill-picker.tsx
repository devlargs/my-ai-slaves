import { type RepoSkill, skillRefs } from "@my-ai-slaves/shared";
import { ChevronRightIcon, SparklesIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Last list per repo, so reopening the composer shows it at once (refreshed when the picker opens). */
const cache = new Map<string, RepoSkill[]>();

/**
 * A repo's own Claude Code skills and custom commands (`.claude/skills`, `.claude/commands`), and the
 * ones the message being written invokes. A skill is invoked by writing `/<name>` in the message
 * (Claude Code expands it there), so the text stays the one thing sent: picking one from the "/" menu only types it.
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
  return { refs, track };
}

/**
 * Toolbar button: types "/" at the caret (after a space when needed), which opens the message box's
 * skill menu. The badge counts the skills the message invokes.
 */
export function SkillsButton({ inputRef, used }: { inputRef: React.RefObject<HTMLTextAreaElement | null>; used: string[] }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      className={cn("gap-1 px-2", used.length > 0 && "text-signal-ink")}
      title={used.length > 0 ? `Uses ${used.map((n) => `/${n}`).join(", ")}. Type / in the message for this repo's skills` : "Type / in the message for this repo's Claude Code skills and commands"}
      aria-label="Skills"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        const box = inputRef.current;
        if (!box) return;
        box.focus();
        const before = box.value.slice(0, box.selectionStart);
        const text = before && !/\s$/.test(before) ? " /" : "/";
        if (!document.execCommand("insertText", false, text)) {
          box.setRangeText(text, box.selectionStart, box.selectionEnd, "end");
          box.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }}
    >
      <SparklesIcon />
      Skills
      {used.length > 0 && <span className="num rounded-full bg-signal px-1.5 text-[10px] leading-4 text-on-signal">{used.length}</span>}
    </Button>
  );
}

/**
 * The list typing "/" opens under (or over) the message box: each matching skill or command with what
 * it does. Arrow keys move, Enter or Tab picks, Esc closes; the box keeps the focus throughout.
 */
export function SkillMenu({
  anchor,
  skills,
  loaded,
  query,
  active,
  onHover,
  onPick,
}: {
  anchor: DOMRect;
  skills: RepoSkill[];
  loaded: boolean;
  query: string;
  active: number;
  onHover: (index: number) => void;
  onPick: (name: string) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // Scroll only the list (scrollIntoView could scroll the page under it too).
    const box = list.current;
    const row = box?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!box || !row) return;
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop - 4;
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight + 4;
  }, [active]);
  const below = window.innerHeight - anchor.bottom;
  const above = anchor.top > below;
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - 8 - Math.min(anchor.width, window.innerWidth - 16)));
  const style: React.CSSProperties = {
    left,
    width: Math.min(anchor.width, window.innerWidth - 16),
    maxHeight: Math.max(120, Math.min(320, (above ? anchor.top : below) - 12)),
    ...(above ? { bottom: window.innerHeight - anchor.top + 4 } : { top: anchor.bottom + 4 }),
  };
  return createPortal(
    <div
      data-skill-menu
      className="fixed z-50 flex flex-col overflow-hidden rounded-lg border border-rule bg-popover text-popover-foreground shadow-float"
      style={style}
      onMouseDown={(e) => e.preventDefault()}
    >
      {skills.length === 0 ? (
        <p className="px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
          {!loaded ? (
            "Loading skills…"
          ) : query ? (
            <>No skill matches <span className="font-mono">/{query}</span>.</>
          ) : (
            <>
              No skills in this repo. Add them under <code className="font-mono text-[11px]">.claude/skills/</code> or{" "}
              <code className="font-mono text-[11px]">.claude/commands/</code>.
            </>
          )}
        </p>
      ) : (
        <ul ref={list} className="scroll-quiet relative min-h-0 flex-1 overflow-auto p-1" role="listbox" aria-label="Repo skills and commands">
          {skills.map((s, i) => (
            <li
              key={s.name}
              data-index={i}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => i !== active && onHover(i)}
              onClick={() => onPick(s.name)}
              className={cn(
                "flex cursor-pointer gap-x-3 gap-y-0.5 rounded-md px-2 py-1.5 max-sm:flex-col",
                i === active ? "bg-paper-2" : "",
              )}
            >
              <span className="flex shrink-0 items-start gap-1 sm:w-48">
                <ChevronRightIcon className={cn("mt-0.5 size-3.5 shrink-0", i === active ? "text-signal-ink" : "invisible")} aria-hidden />
                <span className="min-w-0">
                  <span className={cn("block truncate font-mono text-[12px] font-medium", i === active ? "text-signal-ink" : "text-ink")}>
                    /{s.name}
                  </span>
                  {s.argumentHint && <span className="block truncate font-mono text-[11px] text-muted-foreground">{s.argumentHint}</span>}
                </span>
              </span>
              <span className="line-clamp-3 min-w-0 flex-1 text-[12px] leading-snug text-muted-foreground max-sm:pl-4.5" title={s.description}>
                {s.description || "(no description)"} <span className="label-mono text-[10px]">({s.plugin ? `plugin ${s.plugin} ` : s.personal ? "personal " : ""}{s.kind})</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="shrink-0 border-t border-rule px-3 py-1.5 text-[11px] text-muted-foreground">
        <kbd className="font-mono">↑↓</kbd> move · <kbd className="font-mono">↵</kbd>/<kbd className="font-mono">tab</kbd> pick ·{" "}
        <kbd className="font-mono">esc</kbd> close. Claude Code runs it from your message; Cursor and Gemini ignore it.
      </p>
    </div>,
    document.body,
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
