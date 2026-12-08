import { useGitGraphContext } from "@/components/git-graph/git-graph-context";
import { BranchSidebar } from "@/components/git-graph/sidebar";

/** The left pane: branches, tags, stashes and pull requests, wired to the graph. */
export function BranchesPane() {
  const g = useGitGraphContext();
  if (!g.graph) return null;
  return (
    <BranchSidebar
      graph={g.graph}
      loaded={g.loaded}
      selected={g.selected}
      view={g.view}
      onPick={g.pick}
      onMenu={g.openMenu}
      onCheckout={(ref) => void g.checkout(ref)}
      onPickStash={g.pickStash}
      onStashMenu={g.openStashMenu}
      onShowAll={() => g.setView({ ...g.view, hidden: [], solo: [] })}
      onShowStashes={() => g.setView({ ...g.view, hiddenStashes: [] })}
      pulls={g.pulls}
      pullsLoading={g.pullsLoading}
      onRefreshPulls={() => void g.loadPulls()}
      onPullMenu={g.openPullMenu}
    />
  );
}
