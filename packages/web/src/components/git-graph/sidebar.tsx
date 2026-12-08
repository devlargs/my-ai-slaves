import type { LocalBranch, PullRequestSummary, RemoteBranch, RepoGraph, RepoPullRequests, StashEntry } from "@my-ai-slaves/shared";
import { CloudIcon, LaptopIcon } from "lucide-react";
import type { MouseEvent } from "react";
import { BranchRow } from "@/components/git-graph/components/branch-row";
import { BranchSyncBadge } from "@/components/git-graph/components/branch-sync-badge";
import { BranchTree } from "@/components/git-graph/components/branch-tree";
import { FolderRow } from "@/components/git-graph/components/folder-row";
import { PullRequestsSection } from "@/components/git-graph/components/pull-requests-section";
import { SectionHeader } from "@/components/git-graph/components/section-header";
import { SidebarFilter } from "@/components/git-graph/components/sidebar-filter";
import { StashesSection } from "@/components/git-graph/components/stashes-section";
import { isHiddenRef } from "@/components/git-graph/sidebar.utils";
import { useBranchSidebar } from "@/components/git-graph/use-branch-sidebar";
import type { GraphView, MenuTarget } from "@/components/git-graph/view-state";

export { FolderRow };
export { PullMenu } from "@/components/git-graph/components/pull-menu";
export { StashMenu } from "@/components/git-graph/components/stash-menu";
export { openUrl } from "@/components/git-graph/open-url";

export interface BranchSidebarProps {
  graph: RepoGraph;
  loaded: Set<string>;
  selected: string | null;
  view: GraphView;
  onPick: (hash: string) => void;
  onMenu: (e: MouseEvent, target: MenuTarget) => void;
  /** Double click on a local or remote branch ("origin/main"). */
  onCheckout: (ref: string) => void;
  onPickStash: (stash: StashEntry) => void;
  onStashMenu: (e: MouseEvent, stash: StashEntry) => void;
  onShowAll: () => void;
  onShowStashes: () => void;
  /** Open GitHub pull requests; null until read. */
  pulls: RepoPullRequests | null;
  pullsLoading: boolean;
  onRefreshPulls: () => void;
  onPullMenu: (e: MouseEvent, pr: PullRequestSummary) => void;
}

export function BranchSidebar(props: BranchSidebarProps) {
  const { graph, loaded, selected, view, onPick, onMenu, onCheckout, pulls } = props;
  const s = useBranchSidebar(graph, view, pulls);
  const { closed, toggle, q } = s;
  const localOpen = !closed.has("section:local");
  const remoteOpen = !closed.has("section:remote");

  const renderLocal = (b: LocalBranch, name: string, depth: number) => (
    <BranchRow
      depth={depth}
      name={name}
      commit={b.commit}
      current={b.current}
      loaded={loaded.has(b.commit)}
      selected={selected === b.commit}
      hidden={isHiddenRef(view, b.name)}
      pinned={view.pinned === b.name}
      onPick={onPick}
      onMenu={(e) => onMenu(e, { commit: b.commit, local: b.name, remotes: [] })}
      onCheckout={() => onCheckout(b.name)}
      extra={<BranchSyncBadge branch={b} />}
    />
  );
  const renderRemote = (b: RemoteBranch, name: string, depth: number) => (
    <BranchRow
      depth={depth}
      name={name}
      commit={b.commit}
      loaded={loaded.has(b.commit)}
      selected={selected === b.commit}
      hidden={isHiddenRef(view, b.ref)}
      pinned={view.pinned === b.ref}
      onPick={onPick}
      onMenu={(e) => onMenu(e, { commit: b.commit, local: null, remotes: [b.ref] })}
      onCheckout={() => onCheckout(b.ref)}
    />
  );

  return (
    <aside className="flex w-60 shrink-0 flex-col overflow-hidden rounded-lg border border-rule bg-surface">
      <SidebarFilter count={s.local.length + s.remote.length} view={view} filter={s.filter} onFilter={s.setFilter} onShowAll={props.onShowAll} />
      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto p-1">
        <SectionHeader open={localOpen} onToggle={() => toggle("section:local")} icon={<LaptopIcon className="size-3.5" />} label="Local" count={s.local.length} />
        {localOpen &&
          (s.local.length === 0 ? (
            <p className="px-3 py-1 text-xs text-muted-foreground">{q ? "No match." : "No local branches."}</p>
          ) : (
            <BranchTree nodes={s.localTree} depth={1} prefix="local:" closed={closed} toggle={toggle} render={renderLocal} />
          ))}
        <div className="my-1 border-t border-rule" />
        <SectionHeader open={remoteOpen} onToggle={() => toggle("section:remote")} icon={<CloudIcon className="size-3.5" />} label="Remote" count={s.remote.length} />
        {remoteOpen &&
          (s.remotes.length === 0 ? (
            <p className="px-3 py-1 text-xs text-muted-foreground">{q ? "No match." : "No remotes."}</p>
          ) : (
            s.remotes.map((r) => {
              const key = `remote:${r.name}`;
              const open = !closed.has(key);
              return (
                <div key={r.name}>
                  <FolderRow depth={1} name={r.name} open={open} onToggle={() => toggle(key)} />
                  {open && <BranchTree nodes={r.tree} depth={2} prefix={`${key}/`} closed={closed} toggle={toggle} render={renderRemote} />}
                </div>
              );
            })
          ))}
        <div className="my-1 border-t border-rule" />
        <PullRequestsSection
          graph={graph}
          open={!closed.has("section:pulls")}
          onToggle={() => toggle("section:pulls")}
          filtering={!!q}
          pulls={pulls}
          pullList={s.pullList}
          pullsLoading={props.pullsLoading}
          selected={selected}
          onRefreshPulls={props.onRefreshPulls}
          onPick={onPick}
          onCheckout={onCheckout}
          onPullMenu={props.onPullMenu}
        />
        <div className="my-1 border-t border-rule" />
        <StashesSection
          open={!closed.has("section:stashes")}
          onToggle={() => toggle("section:stashes")}
          filtering={!!q}
          stashes={s.stashes}
          hiddenStashes={s.hiddenStashes}
          selected={selected}
          onShowStashes={props.onShowStashes}
          onPickStash={props.onPickStash}
          onStashMenu={props.onStashMenu}
        />
      </div>
    </aside>
  );
}
