import type { RepoView } from "@my-ai-slaves/shared";
import { AlertTriangleIcon, EyeOffIcon, FolderOpenIcon, Loader2Icon } from "lucide-react";
import { FolderBrowserDialog } from "@/components/folder-browser";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { MACHINE, PLATFORM_HERE, thisMachine } from "@/lib/machine";
import { examplePath } from "../repos.utils";
import { useRepoPathOverlay } from "./use-repo-path-overlay";

interface RepoPathOverlayProps {
  repo: RepoView;
  editing: boolean;
  onEditing: (editing: boolean) => void;
  onFixed: (repo: RepoView) => void;
  onHidden: () => void;
}

/**
 * Over a path-missing repo's settings (dimmed, not clickable underneath): one action, "Set the path
 * on this Mac/PC", or "Hide on this Mac/PC" for a repo that only belongs on the other computer. The
 * overlay stays while you edit the path and goes only once the new one checks out.
 */
export function RepoPathOverlay({ repo, editing, onEditing, onFixed, onHidden }: RepoPathOverlayProps) {
  const { path, setPath, browsing, setBrowsing, busy, error, hideHere, save } = useRepoPathOverlay(
    repo,
    onEditing,
    onFixed,
    onHidden,
  );
  return (
    <div className="z-10 col-start-1 row-start-1 flex min-w-0 items-start justify-center p-2 pt-12 sm:p-6 sm:pt-14">
      <div className="flex w-full max-w-md flex-col gap-3 rounded-xl border border-rule bg-surface p-4 shadow-float">
        <div className="flex items-start gap-2">
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning-ink" />
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[13px] font-medium">
              {repo.needsPath ? `${repo.name} isn't on ${thisMachine} yet` : `${repo.name}'s folder isn't found on ${thisMachine}`}
            </span>
            {repo.availability.message && !repo.needsPath && (
              <span className="text-xs break-all text-muted-foreground">{repo.availability.message}</span>
            )}
            {repo.needsPath && (
              <span className="text-xs text-muted-foreground">
                It came from another computer (there: <code className="font-mono break-all">{repo.path}</code>). Its tasks wait
                until it has a folder here.
              </span>
            )}
          </div>
        </div>
        {editing ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save(path);
            }}
          >
            <Label htmlFor={`repo-path-${repo.id}`}>Folder on {thisMachine}</Label>
            <div className="flex gap-2">
              <Input
                id={`repo-path-${repo.id}`}
                value={path}
                onChange={(e) => setPath(e.target.value)}
                className="font-mono text-xs"
                placeholder={examplePath(MACHINE)}
                autoFocus
                spellCheck={false}
              />
              <Button variant="outline" onClick={() => setBrowsing(true)} aria-label="Browse folders">
                <FolderOpenIcon />
              </Button>
            </div>
            {error && <p className="text-xs break-words text-danger-ink">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => onEditing(false)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={!path.trim() || busy}>
                {busy && <Loader2Icon className="animate-spin" />} Check and save
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <Button className="whitespace-nowrap" onClick={() => onEditing(true)}>
                <FolderOpenIcon /> Set the path on {thisMachine}
              </Button>
              {PLATFORM_HERE && (
                <Button
                  variant="ghost"
                  className="whitespace-nowrap"
                  disabled={busy}
                  title={`Hides ${repo.name} on every ${MACHINE}, not on your other computer. Settings → Security shows it again.`}
                  onClick={() => void hideHere()}
                >
                  <EyeOffIcon /> Hide on {thisMachine}
                </Button>
              )}
            </div>
            {error && <p className="text-xs break-words text-danger-ink">{error}</p>}
          </div>
        )}
      </div>
      <FolderBrowserDialog
        open={browsing}
        onOpenChange={setBrowsing}
        onPick={(picked) => {
          setPath(picked);
          void save(picked);
        }}
      />
    </div>
  );
}
