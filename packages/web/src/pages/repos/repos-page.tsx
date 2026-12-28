import { ArrowLeftIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { pageColumn } from "@/lib/page-column";
import { storageRemove } from "@/lib/utils";
import { RegisterRepoCard } from "./components/register-repo-card";
import { RepoCard } from "./components/repo-card";
import { RepoTile } from "./components/repo-tile";
import { ReposToolbar } from "./components/repos-toolbar";
import { useReposPage } from "./use-repos-page";

// Expanded repos used to be remembered; drop the stale key.
storageRemove("slaves.expandedRepos");

export function ReposPage() {
  const page = useReposPage();
  const { repos, sorted, shown, view, opened, labelNames } = page;

  return (
    <div className={pageColumn}>
      {/* Hidden, not unmounted, while a repo is open: what was typed in the Register card stays. */}
      <div hidden={Boolean(opened)} className={opened ? undefined : "flex flex-col gap-6"}>
        <PageHeader
          title="Repositories"
          description={
            <>
              Tasks run in each repo exactly as it&apos;s checked out. The app never creates, switches or commits
              branches: the repo&apos;s prompts tell the agent how to handle changes.
            </>
          }
        />
        <RegisterRepoCard onRegistered={page.registered} />
      </div>

      {repos?.length === 0 && <p className="text-[13px] text-muted-foreground">No repositories yet.</p>}
      {opened ? (
        <div className="-mb-3">
          <Button size="sm" variant="ghost" className="-ml-2" onClick={page.backToGrid}>
            <ArrowLeftIcon /> All repositories
          </Button>
        </div>
      ) : (
        sorted.length > 0 && (
          <ReposToolbar
            allLabels={page.allLabels}
            labelNames={labelNames}
            activeFilter={page.activeFilter}
            total={sorted.length}
            unlabelled={page.unlabelled}
            onFilter={page.pickFilter}
            canExpand={view === "list" && shown.length > 1}
            onExpandAll={page.expandAll}
            onCollapseAll={page.collapseAll}
            view={view}
            onPickView={page.pickView}
          />
        )
      )}
      {view === "list" &&
        shown.map((repo) => (
          <RepoCard
            key={repo.id}
            repo={repo}
            allLabels={labelNames}
            expanded={page.expanded.has(repo.id)}
            onToggle={() => page.toggle(repo.id)}
            onChange={page.replace}
            onDeleted={() => page.removed(repo.id)}
          />
        ))}
      {view === "grid" && (
        <>
          {!opened && shown.length > 0 && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 3xl:grid-cols-6" aria-label="Repositories">
              {shown.map((repo) => (
                <li key={repo.id} className="min-w-0">
                  <RepoTile repo={repo} running={page.running.has(repo.id)} onOpen={() => page.openRepo(repo.id)} />
                </li>
              ))}
            </ul>
          )}
          {page.visited.map((id) => {
            const repo = sorted.find((r) => r.id === id);
            if (!repo) return null;
            const isOpen = opened?.id === id;
            return (
              <div key={id} hidden={!isOpen}>
                <RepoCard
                  repo={repo}
                  allLabels={labelNames}
                  expanded={isOpen}
                  onChange={page.replace}
                  onDeleted={() => page.removed(id)}
                />
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
