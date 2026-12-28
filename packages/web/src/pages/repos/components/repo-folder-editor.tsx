import type { RepoView } from "@my-ai-slaves/shared";
import { FolderOpenIcon, Loader2Icon } from "lucide-react";
import { FolderBrowserDialog } from "@/components/folder-browser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MACHINE, thisMachine } from "@/lib/machine";
import { examplePath } from "../repos.utils";
import { RepoSettingRow } from "./repo-setting-row";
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
    <RepoSettingRow
      label={`Folder on ${thisMachine}`}
      htmlFor={`folder-${repo.id}`}
      hint="Moved, or the wrong repo? Pick its folder. Labels, accounts, prompts and scripts stay."
    >
      <form
        className="flex w-full flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Input
          id={`folder-${repo.id}`}
          value={path}
          onChange={(e) => edit(e.target.value)}
          className="min-w-0 flex-1 font-mono text-xs"
          placeholder={examplePath(MACHINE)}
          spellCheck={false}
        />
        <Button variant="outline" size="icon" onClick={() => setBrowsing(true)} aria-label="Browse folders" disabled={busy}>
          <FolderOpenIcon />
        </Button>
        {changed && (
          <Button type="submit" disabled={busy}>
            {busy && <Loader2Icon className="animate-spin" />} Change
          </Button>
        )}
      </form>
      {error && <p className="text-xs break-words text-danger-ink">{error}</p>}
      <FolderBrowserDialog open={browsing} onOpenChange={setBrowsing} onPick={edit} />
    </RepoSettingRow>
  );
}
