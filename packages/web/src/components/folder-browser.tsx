import type { FsBrowseResponse } from "@my-ai-slaves/shared";
import { ArrowUpIcon, FolderGit2Icon, FolderIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, attempt } from "@/lib/api";
import { thisMachine } from "@/lib/machine";
import { storageGet, storageSet } from "@/lib/utils";

/** Where the last picked repo sits (per machine / SSH host), so the next pick starts next to it. */
const lastFolderKey = (host: string | null) => `slaves.folderBrowser.last.${host ?? "local"}`;

export function FolderBrowserDialog({
  open,
  onOpenChange,
  onPick,
  host = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (path: string) => void;
  /** Browse folders on this SSH host instead of this Mac. */
  host?: string | null;
}) {
  const [data, setData] = useState<FsBrowseResponse | null>(null);
  const [pathInput, setPathInput] = useState("");
  const [loading, setLoading] = useState(false);

  const load = async (path?: string, fallbackHome = false) => {
    setLoading(true);
    let res = await attempt(api.browse(path, host));
    // The remembered folder may be gone (or on a drive that isn't there): start at home instead.
    if (!res && fallbackHome && path) res = await attempt(api.browse(undefined, host));
    setLoading(false);
    if (res) {
      setData(res);
      setPathInput(res.path);
    }
  };

  // A different machine starts over at its home folder.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the host changes
  useEffect(() => {
    setData(null);
  }, [host]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: load on open
  useEffect(() => {
    if (open && !data) void load(storageGet(lastFolderKey(host)) ?? undefined, true);
  }, [open, data]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogTitle>Choose a repository folder</DialogTitle>
        <DialogDescription>{host ? `Folders on ${host}.` : `Folders on ${thisMachine}.`} Git repositories are marked.</DialogDescription>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void load(pathInput);
          }}
        >
          <Input value={pathInput} onChange={(e) => setPathInput(e.target.value)} className="font-mono text-xs" />
          <Button type="submit" variant="outline" disabled={loading}>
            Go
          </Button>
        </form>
        <div className="scroll-quiet h-80 overflow-auto rounded-lg border border-rule bg-surface">
          {data?.parent && (
            <button
              type="button"
              onClick={() => void load(data.parent ?? undefined)}
              className="flex w-full cursor-pointer items-center gap-2 border-b border-rule px-3 py-1.5 text-left text-[13px] transition-colors hover:bg-paper-2"
            >
              <ArrowUpIcon className="size-4 text-muted-foreground" /> ..
            </button>
          )}
          {data?.dirs.length === 0 && <p className="p-3 text-[13px] text-muted-foreground">No sub-folders.</p>}
          {data?.dirs.map((d) => (
            <button
              type="button"
              key={d.path}
              onClick={() => void load(d.path)}
              className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-[13px] transition-colors hover:bg-paper-2"
            >
              {d.isGitRepo ? (
                <FolderGit2Icon className="size-4 text-signal-ink" />
              ) : (
                <FolderIcon className="size-4 text-muted-foreground" />
              )}
              <span className="min-w-0 flex-1 truncate">{d.name}</span>
              {d.isGitRepo && <Badge>git</Badge>}
            </button>
          ))}
        </div>
        <DialogFooter className="items-center">
          <span className="mr-auto truncate font-mono text-[11px] text-muted-foreground">
            {data?.isGitRepo ? "This folder is a git repository" : "Not a git repository"}
          </span>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!data?.isGitRepo}
            onClick={() => {
              if (data) {
                if (data.parent) storageSet(lastFolderKey(host), data.parent);
                onPick(data.path);
                // Reopen next time in the folder that holds this repo, not inside it.
                setData(null);
              }
              onOpenChange(false);
            }}
          >
            Use this folder
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
