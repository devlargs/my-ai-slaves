import { ChevronDownIcon, GitGraphIcon } from "lucide-react";
import { useState } from "react";
import { GitGraphDialog } from "@/components/git-graph";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useRepoName } from "@/lib/hooks";

type RepoGraphButtonProps = { repos: string[] };

/**
 * Opens the commit graph (the Repos page's view) of the task's repo, any time, to see what changed.
 * A cross-repo task gets a small menu to pick which of its repos.
 */
export function RepoGraphButton({ repos }: RepoGraphButtonProps) {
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
