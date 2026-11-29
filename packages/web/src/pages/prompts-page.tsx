import type { SavedPromptView } from "@my-ai-slaves/shared";
import { ChevronRightIcon, LibraryBigIcon, PlusIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { DropZone, MissingFilesNote, PromptFiles, sameFiles, useAttachments } from "@/components/attachments";
import { ConfirmButton } from "@/components/confirm-dialog";
import { FullscreenButton, FullscreenEditor } from "@/components/fullscreen-editor";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { api, attempt } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { cn } from "@/lib/utils";

/** The saved prompt library: reusable prompts you bind to a task message or reply. */
export function PromptsPage() {
  const { data: prompts, setData, reload } = useApi<SavedPromptView[]>(() => api.getPrompts(), [], "prompts");
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const sorted = useMemo(() => (prompts ? sortByName(prompts) : undefined), [prompts]);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-5 lg:px-8 lg:py-8">
      <PageHeader
        title="Prompts"
        className="items-start"
        description="Saved prompts you can bind to any task or reply with the Prompts button in the composer. They're sent as written, after the base prompts and before your message, in the order you added them, with any screenshots you attach to them."
        actions={
          <Button variant="signal" onClick={() => setAdding(true)}>
            <PlusIcon /> Add prompt
          </Button>
        }
      />

      <NewPromptDialog
        open={adding}
        onOpenChange={setAdding}
        onCreated={(p) => {
          setAdding(false);
          setExpanded((prev) => new Set(prev).add(p.id));
          void reload();
        }}
      />

      {prompts?.length === 0 && (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-rule-strong p-5">
          <LibraryBigIcon className="size-5 text-muted-foreground" />
          <p className="text-[13px] text-muted-foreground">
            No saved prompts yet. Add your first one with Add prompt, for example &ldquo;Analyze a Jira ticket&rdquo; or &ldquo;Plan
            first and wait for my OK&rdquo;.
          </p>
        </div>
      )}

      {sorted && sorted.length > 0 && (
        <Card className="overflow-hidden">
          <table className="w-full table-fixed text-[13px]">
            <thead>
              <tr className="border-b border-rule text-left text-muted-foreground">
                <th className="w-[38%] py-2 pr-4 pl-10 font-medium max-sm:w-auto">Name</th>
                <th className="px-3 py-2 font-medium max-sm:hidden">Prompt</th>
                <th className="w-12 px-2 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((p) => (
                <PromptRows
                  key={p.id}
                  prompt={p}
                  expanded={expanded.has(p.id)}
                  onToggle={() => toggle(p.id)}
                  onSaved={(saved) => setData((list) => list?.map((x) => (x.id === saved.id ? saved : x)))}
                  onDeleted={() => void reload()}
                />
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

/** The library shown alphabetically by name (case-insensitive, numbers in numeric order). */
function sortByName(prompts: SavedPromptView[]): SavedPromptView[] {
  return [...prompts].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
}

function NewPromptDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (p: SavedPromptView) => void;
}) {
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const files = useAttachments();
  const canAdd = name.trim() !== "" && !busy && !files.uploading && !files.failed;

  const add = async () => {
    if (!canAdd) return;
    setBusy(true);
    const created = await attempt(api.createPrompt({ name: name.trim(), body, attachmentIds: files.ids }));
    setBusy(false);
    if (created) {
      setName("");
      setBody("");
      files.clear();
      onCreated(created);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogTitle>New prompt</DialogTitle>
        <DialogDescription className="text-[13px]">
          Sent exactly as written whenever you bind it to a task or reply.
        </DialogDescription>
        <form
          className="flex min-h-0 flex-col gap-3 overflow-y-auto"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-prompt-name">Name</Label>
            <Input
              id="new-prompt-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Analyze Jira ticket"
              maxLength={120}
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <Label htmlFor="new-prompt-body">Prompt</Label>
              <span className="ml-auto">
                <FullscreenButton onClick={() => setFullscreen(true)} />
              </span>
            </div>
            <DropZone attachments={files}>
              <Textarea
                id="new-prompt-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onPaste={files.onPaste}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void add();
                  }
                }}
                placeholder="Exactly what should be sent when you bind this prompt."
                className="min-h-40 font-mono text-xs"
              />
            </DropZone>
            <PromptFiles attachments={files} />
          </div>
          <FullscreenEditor
            open={fullscreen}
            onOpenChange={setFullscreen}
            title={name.trim() ? `New prompt: ${name.trim()}` : "New prompt"}
            value={body}
            onChange={setBody}
            placeholder="Exactly what should be sent when you bind this prompt."
          />
          <DialogFooter className="flex-wrap">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" variant="signal" disabled={!canAdd}>
              <PlusIcon /> Add prompt
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PromptRows({
  prompt,
  expanded,
  onToggle,
  onSaved,
  onDeleted,
}: {
  prompt: SavedPromptView;
  expanded: boolean;
  onToggle: () => void;
  onSaved: (p: SavedPromptView) => void;
  onDeleted: () => void;
}) {
  const [name, setName] = useState(prompt.name);
  const [body, setBody] = useState(prompt.body);
  const [busy, setBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const files = useAttachments(prompt.attachments);
  const { reset } = files;
  useEffect(() => {
    setName(prompt.name);
    setBody(prompt.body);
  }, [prompt.name, prompt.body]);
  const savedFiles = prompt.attachments.map((a) => a.id).join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the saved files change
  useEffect(() => reset(prompt.attachments), [savedFiles, reset]);
  const dirty = name.trim() !== prompt.name || body !== prompt.body || !sameFiles(files, prompt.attachments);
  const canSave = dirty && Boolean(name.trim()) && !busy && !files.uploading && !files.failed;

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    const saved = await attempt(api.updatePrompt(prompt.id, { name: name.trim(), body, attachmentIds: files.ids }));
    setBusy(false);
    if (saved) onSaved(saved);
  };

  return (
    <>
      <tr className="border-t border-rule first:border-t-0">
        <td className="px-2 py-1.5" colSpan={2}>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
          >
            <ChevronRightIcon
              className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-150", expanded && "rotate-90")}
            />
            <span className="flex w-[calc(38%-1rem)] min-w-0 shrink-0 items-center gap-2 max-sm:flex-1">
              <span className="truncate font-medium">{prompt.name}</span>
              {dirty && <Badge variant="warning">unsaved</Badge>}
            </span>
            <span className="min-w-0 flex-1 truncate pl-3 text-xs text-muted-foreground max-sm:hidden">
              {prompt.body.trim().split("\n")[0] || "(empty)"}
            </span>
            {prompt.attachments.length > 0 && (
              <span className="num shrink-0 text-[11px] text-muted-foreground">
                {prompt.attachments.length} file{prompt.attachments.length === 1 ? "" : "s"}
              </span>
            )}
          </button>
        </td>
        <td className="px-2 py-1.5 text-right">
          <ConfirmButton
            size="sm"
            variant="ghost"
            className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
            aria-label={`Delete ${prompt.name}`}
            title={`Delete “${prompt.name}”?`}
            description="It disappears from the library. Tasks already queued with it won't send it; their history says so."
            confirmLabel="Delete prompt"
            onConfirm={async () => {
              if (await attempt(api.deletePrompt(prompt.id))) onDeleted();
            }}
          >
            <Trash2Icon />
          </ConfirmButton>
        </td>
      </tr>
      <tr hidden={!expanded} className="border-t border-rule">
        <td colSpan={3} className="px-4 py-4">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`prompt-name-${prompt.id}`}>Name</Label>
              <Input id={`prompt-name-${prompt.id}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <Label htmlFor={`prompt-body-${prompt.id}`}>Prompt</Label>
                <span className="ml-auto">
                  <FullscreenButton onClick={() => setFullscreen(true)} />
                </span>
              </div>
              <DropZone attachments={files}>
                <Textarea
                  id={`prompt-body-${prompt.id}`}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  onPaste={files.onPaste}
                  onKeyDown={(e) => {
                    if (e.key === "s" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      void save();
                    }
                  }}
                  className="min-h-36 font-mono text-xs"
                />
              </DropZone>
              <PromptFiles attachments={files} />
              <MissingFilesNote prompt={prompt} />
            </div>
            <FullscreenEditor
              open={fullscreen}
              onOpenChange={setFullscreen}
              title={`Prompt: ${prompt.name}`}
              note={`Stored in .data/prompts.json as "${prompt.id}"`}
              value={body}
              onChange={setBody}
              dirty={dirty}
              saving={busy}
              onSave={() => void save()}
            />
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-muted-foreground">id: {prompt.id}</span>
              <Button size="sm" disabled={!canSave} onClick={() => void save()}>
                <SaveIcon /> Save
              </Button>
            </div>
          </div>
        </td>
      </tr>
    </>
  );
}
