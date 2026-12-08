import { type ActivityEntry, type Attachment, NO_REPO, skillRefs, type TaskMode, type TaskView } from "@my-ai-slaves/shared";
import {
  ActivityIcon,
  CheckIcon,
  ClockIcon,
  ChevronDownIcon,
  FileDiffIcon,
  GitGraphIcon,
  HistoryIcon,
  MinusIcon,
  PinIcon,
  SendIcon,
  Trash2Icon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ActivityTimeline } from "@/components/activity-timeline";
import { ConfirmButton } from "@/components/confirm-dialog";
import { AttachButton, AttachmentList, AttachmentTray, DropZone, useAttachments } from "@/components/attachments";
import { DiffPanel, ReviewActions } from "@/components/diff-panel";
import { GitGraphDialog } from "@/components/git-graph";
import { LiveOutput } from "@/components/live-output";
import {
  BoundPromptChips,
  librarySection,
  PromptPicker,
  useBoundPrompts,
  usePromptLibrary,
} from "@/components/prompt-picker";
import { SkillMark, SkillsButton, useRepoSkills, useSkillRefs } from "@/components/skill-picker";
import { TaskStatusBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, attempt } from "@/lib/api";
import { useApi, useRepoName, useTaskSubscription } from "@/lib/hooks";
import { cn, storageGet } from "@/lib/utils";
import { draftKey, forgetDraft, replyDraft, readMessage, unsendableReason } from "./drafts";
import { MessageInput, SendBlockedNote } from "./message-input";
import { MODE_OPTIONS, MODE_TITLE, NO_REPO_MODE_TITLE, replyModeDefault } from "./modes";
import { Linkified } from "@/components/linkified";
import { latestFirstRunStart } from "@/lib/first-run";

export function TaskDetail({ task }: { task: TaskView }) {
  const repoName = useRepoName();
  useTaskSubscription(task.id);
  const awaitingReview = task.status === "needs-review" || task.status === "interrupted";
  // Ask and Plan runs are read-only: whatever changed in the checkout meanwhile isn't theirs, so no Diff tab.
  const readOnly = task.mode === "ask" || task.mode === "plan";
  const reviewable = Boolean(task.checkout || task.branch) && awaitingReview && !readOnly;
  // A finished run stays on Live; the Diff tab is there when you want it.
  const [tab, setTab] = useState("live");
  const history = useApi(() => api.taskHistory(task.id), [task.id, task.updatedAt], `task-history:${task.id}`);
  // Once the task has run, "View exact text" shows the message as sent, so it isn't repeated under the tabs.
  const ranOnce = history.data ? latestFirstRunStart(history.data) !== undefined : false;

  useEffect(() => {
    if (task.status === "running") setTab("live");
  }, [task.status]);
  useEffect(() => {
    if (readOnly && tab === "diff") setTab("live");
  }, [readOnly, tab]);

  return (
    // Narrow windows: the pane scrolls as one page (the queue page's wrapper), so the title block can
    // scroll away; the tab area keeps a fixed share of the window and the reply box stays at the bottom.
    // Wide windows: everything above the reply box scrolls inside the pane (the tab area keeps a minimum height)
    // and the reply box never shrinks, so a short window still shows the box to reply in.
    <div className="flex min-h-full flex-col lg:h-full lg:min-h-0">
      <div className="scroll-quiet flex flex-col lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
      <div className="border-b border-rule px-4 lg:px-6 pt-4 pb-0">
        <div className="flex flex-wrap items-start justify-end gap-x-3 gap-y-1.5">
          <h2 className="title-display min-w-0 flex-1 basis-48 truncate text-lg leading-snug" title={task.title}>
            {task.title}
          </h2>
          <TaskStatusBadge status={task.status} className="mt-1 shrink-0" />
          <RepoGraphButton repos={[task.repo, ...task.extraRepos.map((x) => x.repo)]} />
          {(task.status === "pending" || task.status === "running") && <DiscardTaskButton task={task} withLabel />}
          <PinTaskButton task={task} withLabel />
        </div>
        <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground">
          <Meta label="repo" value={repoName(task.repo)} />
          {task.extraRepos.length > 0 && <Meta label="also" value={task.extraRepos.map((x) => repoName(x.repo)).join(", ")} />}
          {task.currentAccount && <Meta label="account" value={task.currentAccount} />}
          {task.accountOverride && <Meta label="override" value={task.accountOverride} />}
          {task.model && <Meta label="model" value={task.model} />}
          {task.effort && <Meta label="effort" value={task.effort} />}
          {task.mode !== "auto" && <Meta label="mode" value={task.mode} />}
          {task.checkout && <Meta label="started on" value={`${task.checkout.ref}@${task.checkout.commit.slice(0, 7)}`} />}
          {!task.checkout && task.branch && <Meta label="old branch" value={task.branch.name} />}
          {task.source && (
            <div className="flex min-w-0 gap-1">
              <dt className="text-muted-foreground/70">from</dt>
              <dd className="truncate">
                <a href={task.source.url} target="_blank" rel="noreferrer" className="text-signal-ink hover:underline">
                  Issue #{task.source.number}
                </a>
              </dd>
            </div>
          )}
          <Meta label="id" value={task.id} />
        </dl>
        {task.waitingNote && (
          <div className="mt-2 flex items-start gap-1.5 text-xs text-warning-ink">
            <ClockIcon className="mt-px size-3.5 shrink-0" /> {task.waitingNote}
          </div>
        )}
        <PromptReceived entries={history.data} attachments={task.attachments} />
        <Tabs value={tab} onValueChange={setTab} className="mt-3">
          <TabsList className="border-b-0">
            <TabsTrigger value="live">
              <ActivityIcon /> Live
            </TabsTrigger>
            {!readOnly && (
              <TabsTrigger value="diff" disabled={!reviewable}>
                <FileDiffIcon /> Diff
              </TabsTrigger>
            )}
            <TabsTrigger value="history">
              <HistoryIcon /> History
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col px-4 lg:px-6 py-4 max-lg:h-[70dvh] max-lg:flex-none lg:min-h-56">
        <TabsList className="hidden">
          <TabsTrigger value="live">
            <ActivityIcon /> Live
          </TabsTrigger>
          {!readOnly && (
            <TabsTrigger value="diff" disabled={!reviewable}>
              <FileDiffIcon /> Diff
            </TabsTrigger>
          )}
          <TabsTrigger value="history">
            <HistoryIcon /> History
          </TabsTrigger>
        </TabsList>
        <TabsContent value="live" className="flex min-h-0 flex-col gap-3">
          {readOnly && awaitingReview && !task.pinned && (
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <ReviewActions task={task} onDone={() => setTab("history")} />
            </div>
          )}
          <LiveOutput taskId={task.id} running={task.status === "running"} />
        </TabsContent>
        <TabsContent value="diff" className="flex min-h-0 flex-col">
          {reviewable && (
            <DiffPanel
              taskId={task.id}
              version={task.updatedAt}
              actions={task.pinned ? undefined : <ReviewActions task={task} onDone={() => setTab("history")} />}
            />
          )}
        </TabsContent>
        <TabsContent value="history" className="scroll-quiet min-h-0 overflow-auto">
          <TaskHistory taskId={task.id} version={task.updatedAt} />
        </TabsContent>
      </Tabs>
      {history.data && !ranOnce && (
        <details open className="group mx-4 mb-3 lg:mx-6 rounded-lg border border-rule bg-surface text-xs open:pb-3">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-muted-foreground transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
            <span className="label-mono">Task message</span>
            {task.attachments.length > 0 && (
              <span className="text-[11px]">
                · {task.attachments.length} file{task.attachments.length === 1 ? "" : "s"}
              </span>
            )}
            <span className="ml-auto text-[11px] group-open:hidden">Show</span>
            <span className="ml-auto hidden text-[11px] group-open:inline">Hide</span>
          </summary>
          <pre className="scroll-quiet mx-3 max-h-40 overflow-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-ink-2">
            <Linkified text={task.message} />
          </pre>
          <AttachmentList files={task.attachments} className="mx-3 mt-2" />
        </details>
      )}
      </div>
      {task.pinned ? (
        <p className="mx-4 mb-3 text-xs text-muted-foreground lg:mx-6">Pinned. Unpin it to reply, mark it finished or discard it.</p>
      ) : (task.status === "needs-review" || (task.status === "interrupted" && task.session)) && <ReplyBox key={task.id} taskId={task.id} repo={task.repo} taskMode={task.mode} />}
    </div>
  );
}

export function TaskHistory({ taskId, version }: { taskId: string; version?: string }) {
  const { data, loading } = useApi(() => api.taskHistory(taskId), [taskId, version], `task-history:${taskId}`);
  if (loading && !data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return <ActivityTimeline entries={data ?? []} />;
}

/**
 * The reply box under a task. `resumes` = false when the task's session wasn't recorded (an older task in
 * History): the reply then starts a new session as the task's message. `onSent` runs after it is queued.
 */
export function ReplyBox({
  taskId,
  repo,
  taskMode,
  resumes = true,
  onSent,
}: {
  taskId: string;
  /** The task's main repo: its skills / commands can be used in the reply. */
  repo: string;
  taskMode: TaskMode;
  resumes?: boolean;
  onSent?: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  // The mode for this reply's run (and the task's from then on): a plan is approved in Auto.
  const [mode, setMode] = useState<TaskMode>(() => replyModeDefault(taskMode));
  useEffect(() => setMode(replyModeDefault(taskMode)), [taskMode]);
  const [hasText, setHasText] = useState(() => Boolean(storageGet(draftKey(replyDraft(taskId)))?.trim()));
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const files = useAttachments([], draftKey(replyDraft(taskId)));
  const library = usePromptLibrary();
  const bound = useBoundPrompts();
  const repoSkills = useRepoSkills(repo);
  const skillUse = useSkillRefs(repoSkills.skills, input);
  const canSend = (hasText || files.files.length > 0) && !busy && !files.uploading && !files.failed;
  const send = async () => {
    const message = readMessage(input, replyDraft(taskId));
    if (!canSend || (!message.trim() && files.ids.length === 0)) return;
    const reason = unsendableReason(input, replyDraft(taskId));
    setBlocked(reason);
    if (reason) return;
    setBusy(true);
    const ok = await attempt(api.replyTask(taskId, message, files.ids, bound.ids, mode, skillRefs(message, repoSkills.skills.map((s) => s.name))));
    setBusy(false);
    if (ok !== undefined) {
      if (input.current) input.current.value = "";
      forgetDraft(replyDraft(taskId));
      setHasText(false);
      skillUse.track("");
      files.clear();
      bound.setIds([]);
      onSent?.();
    }
  };
  const hint = resumes
    ? "The session already has the base and repo prompts from its first run."
    : "This task's session wasn't recorded, so the reply starts a new session and gets the base and repo prompts.";
  return (
    <div className="shrink-0 border-t border-rule bg-paper px-4 lg:px-6 py-3 max-lg:sticky max-lg:bottom-0 max-lg:z-10">
      <DropZone attachments={files}>
        <div className="rounded-lg border border-rule-strong bg-surface transition-[border-color,box-shadow] duration-150 focus-within:border-signal/60 focus-within:ring-3 focus-within:ring-signal/10">
          {bound.ids.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-2.5 pt-2">
              <BoundPromptChips sections={[librarySection(library, bound)]} />
            </div>
          )}
          <MessageInput
            inputRef={input}
            skills={repoSkills}
            draft={replyDraft(taskId)}
            aria-label="Reply"
            onHasText={setHasText}
            onText={(text) => {
              setBlocked(null);
              skillUse.track(text);
            }}
            onPaste={files.onPaste}
            onSubmit={() => void send()}
            placeholder={
              resumes
                ? "Reply to continue this session, e.g. answer its plan or ask for changes."
                : "Reply to queue this task again with a new message."
            }
            className="max-h-56 min-h-16 [@media(max-height:640px)]:max-h-28 [@media(max-height:640px)]:min-h-10"
          />
          <SendBlockedNote reason={blocked} />
          {files.files.length > 0 && (
            <div className="px-2.5 pb-2">
              <AttachmentTray attachments={files} />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1 border-t border-rule px-1.5 py-1.5">
            <AttachButton attachments={files} />
            <PromptPicker
              sections={[librarySection(library, bound)]}
              footer={`Sent before your reply. ${hint}`}
            />
            <SkillsButton inputRef={input} used={skillUse.refs} />
            <span className="flex max-w-full min-w-0" title={repo === NO_REPO ? NO_REPO_MODE_TITLE : MODE_TITLE}>
              <Select
                aria-label="Mode"
                value={repo === NO_REPO ? "ask" : mode}
                disabled={repo === NO_REPO}
                onValueChange={(v) => setMode(v as TaskMode)}
                className="h-7 min-w-0 border-transparent bg-transparent text-xs whitespace-nowrap hover:bg-paper-2"
                options={MODE_OPTIONS}
              />
            </span>
            <span className="min-w-0 flex-1 basis-32 truncate text-[11px] text-muted-foreground" title={hint}>
              {resumes ? "Continues the same session. Base and repo prompts aren't re-sent." : "Starts a new session in the queue."}
            </span>
            <Button size="sm" variant="signal" className="ml-auto" disabled={!canSend} onClick={() => void send()}>
              <SendIcon /> {files.uploading ? "Uploading…" : "Reply"}
            </Button>
          </div>
        </div>
      </DropZone>
    </div>
  );
}

/**
 * Opens the commit graph (the Repos page's view) of the task's repo, any time, to see what changed.
 * A cross-repo task gets a small menu to pick which of its repos.
 */
function RepoGraphButton({ repos }: { repos: string[] }) {
  const repoName = useRepoName();
  const [openRepo, setOpenRepo] = useState<string | null>(null);
  const button = (onClick?: () => void) => (
    <Button size="sm" variant="ghost" className="text-muted-foreground" title="Open the repo's commit graph" onClick={onClick}>
      <GitGraphIcon /> Git graph
      {repos.length > 1 && <ChevronDownIcon />}
    </Button>
  );
  return (
    <>
      {repos.length > 1 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>{button()}</DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {repos.map((id) => (
              <DropdownMenuItem key={id} onSelect={() => setOpenRepo(id)}>
                {repoName(id)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        button(() => setOpenRepo(repos[0] ?? null))
      )}
      <GitGraphDialog
        repoId={openRepo ?? repos[0] ?? ""}
        repoName={repoName(openRepo ?? repos[0] ?? "")}
        open={openRepo !== null}
        onOpenChange={(open) => !open && setOpenRepo(null)}
      />
    </>
  );
}

/**
 * Pin a task waiting for review (listed first, locked until unpinned) or unpin it. Offered only for a
 * needs-review or pinned task; renders nothing otherwise.
 */
export function PinTaskButton({ task, withLabel = false }: { task: TaskView; withLabel?: boolean }) {
  const pinned = Boolean(task.pinned);
  if (!pinned && task.status !== "needs-review") return null;
  const label = pinned ? "Unpin" : "Pin";
  return (
    <Button
      size={withLabel ? "sm" : "icon-sm"}
      variant="ghost"
      className={cn("shrink-0", pinned ? "text-signal hover:text-signal" : "text-muted-foreground")}
      aria-label={`${label} ${task.title}`}
      aria-pressed={pinned}
      title={
        pinned
          ? "Pinned. Click to unpin: it can be replied to, marked finished or discarded again"
          : "Pin: keep it at the top of the queue; it can't be replied to, marked finished or discarded until unpinned"
      }
      onClick={(e) => {
        e.stopPropagation();
        void attempt(api.pinTask(task.id, !pinned));
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <PinIcon className={pinned ? "fill-current" : undefined} />
      {withLabel && label}
    </Button>
  );
}

/** Remove a task in any state, after confirming what is lost. Running tasks are stopped first. */
export function DiscardTaskButton({ task, withLabel = false }: { task: TaskView; withLabel?: boolean }) {
  const what = "removes it from the queue. Nothing in the repo is touched: its changes stay where the agent left them";
  return (
    // Stops clicks and keys (also from the dialog, which React bubbles through) from selecting the card.
    <span
      className="contents"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      role="presentation"
    >
      <ConfirmButton
        size={withLabel ? "sm" : "icon-sm"}
        variant="ghost"
        className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
        aria-label={`Discard ${task.title}`}
        title={`Discard “${task.title}”?`}
        description={
          task.status === "draft" ? (
            <p>Deletes the draft. It never ran, so nothing is kept in History.</p>
          ) : (
            <p>
              {task.status === "running" ? "Stops the run, then " : "This "}
              {what}. The task&apos;s record stays in History.
            </p>
          )
        }
        confirmLabel={task.status === "running" ? "Stop and discard" : "Discard"}
        onConfirm={() => attempt(api.discardTask(task.id))}
      >
        <Trash2Icon />
        {withLabel && "Discard"}
      </ConfirmButton>
    </span>
  );
}

/**
 * What the CLI actually received: read from the run's "started" activity entry, which records the
 * exact text piped to the CLI. Shows the run that carried the base prompts (the session's first run).
 */
function PromptReceived({ entries: data, attachments }: { entries: ActivityEntry[] | undefined; attachments: Attachment[] }) {
  const [open, setOpen] = useState(false);
  const starts = (data ?? []).filter((e) => e.event === "started");
  const fresh = latestFirstRunStart(data ?? []);
  if (!data) return null;
  if (!fresh) {
    return (
      <p className="mt-2 text-xs text-muted-foreground">
        Not run yet. Turn on &ldquo;Preview prompt&rdquo; in the composer to see exactly what it will receive.
      </p>
    );
  }
  const layers = (fresh.data?.layers as { name: string; included: boolean }[] | undefined) ?? [];
  const has = (name: string) => layers.find((l) => l.name === name)?.included ?? false;
  const prompt = String(fresh.data?.prompt ?? "");
  const replies = starts.filter((e) => e.data?.kind === "reply").length;
  const layer = (name: string, label: string) => (
    <span className={cn("inline-flex items-center gap-1", has(name) ? "text-success-ink" : "text-muted-foreground")}>
      {has(name) ? <CheckIcon className="size-3" /> : <MinusIcon className="size-3" />}
      {label}
      {!has(name) && name !== "attachments" && <span className="text-muted-foreground"> (blank)</span>}
    </span>
  );
  return (
    <div className="mt-2.5 rounded-md border border-rule bg-surface text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-1.5">
        <span className="text-ink-2">
          {fresh.account ?? "The CLI"} received{replies > 0 ? " (first run)" : ""}:
        </span>
        {layer("global", "global base prompt")}
        {fresh.data?.repoPrompts === undefined ? (
          layer("repo", "repo base prompt")
        ) : has("repo") ? (
          <span className="inline-flex items-center gap-1 text-success-ink">
            <CheckIcon className="size-3" />
            repo:{" "}
            {(fresh.data.repoPrompts as { repo?: string; name: string }[])
              .map((p) => (p.repo && p.repo !== fresh.repo ? `${p.repo}: ${p.name}` : p.name))
              .join(", ")}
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
            saved: {((fresh.data?.boundPrompts as { name: string }[] | undefined) ?? []).map((p) => p.name).join(", ")}
          </span>
        )}
        {layer("message", "your message")}
        {Array.isArray(fresh.data?.skills) && fresh.data.skills.length > 0 && (
          <span className="inline-flex items-center gap-1 text-success-ink">
            <CheckIcon className="size-3" />
            skill: <SkillMark skills={(fresh.data.skills as unknown[]).map(String)} />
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
          <Linkified text={prompt} />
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

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 gap-1">
      <dt className="text-muted-foreground/70">{label}</dt>
      <dd className="truncate text-ink-2">{value}</dd>
    </div>
  );
}
