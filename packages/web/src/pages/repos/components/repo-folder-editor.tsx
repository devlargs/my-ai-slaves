import type { RepoView } from "@my-ai-slaves/shared";
import { FolderOpenIcon, Loader2Icon } from "lucide-react";
import { FolderBrowserDialog } from "@/components/folder-browser";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { MACHINE, thisMachine } from "@/lib/machine";
import { examplePath } from "../repos.utils";
import { useRepoFolderEditor } from "./use-repo-folder-editor";

interface RepoFolderEditorProps {
  repo: RepoView;
  onChange: (repo: RepoView) => void;
}

/**
 * The repo's folder on this computer, changeable at any time (one registered from the wrong folder,
 * or moved). Picking a folder in the browser only fills the field; Change checks and saves it.
 */
export function RepoFolderEditor({ repo, onChange }: RepoFolderEditorProps) {
  const { path, edit, browsing, setBrowsing, busy, error, changed, save } = useRepoFolderEditor(repo, onChange);
  return (
    <form
      className="mb-5 flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Label htmlFor={`folder-${repo.id}`}>Folder on {thisMachine}</Label>
      <div className="flex gap-2">
        <Input
          id={`folder-${repo.id}`}
          value={path}
          onChange={(e) => edit(e.target.value)}
          className="font-mono text-xs"
          placeholder={examplePath(MACHINE)}
          spellCheck={false}
        />
        <Button variant="outline" onClick={() => setBrowsing(true)} aria-label="Browse folders" disabled={busy}>
          <FolderOpenIcon />
        </Button>
        <Button type="submit" variant="outline" disabled={!changed || busy}>
          {busy && <Loader2Icon className="animate-spin" />} Change
        </Button>
      </div>
      {error ? (
        <p className="text-xs break-words text-danger-ink">{error}</p>
      ) : (
        <span className="text-[11px] text-muted-foreground">
          Pointed at the wrong repo, or moved it? Pick its folder here. Labels, accounts, prompts and scripts stay.
        </span>
      )}
      <FolderBrowserDialog open={browsing} onOpenChange={setBrowsing} onPick={edit} />
    </form>
  );
}
