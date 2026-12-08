import { CheckoutAlert } from "@/components/git-graph/checkout-alert";
import { useGitGraphContext } from "@/components/git-graph/git-graph-context";
import { currentLocalBranch } from "@/components/git-graph/git-graph.utils";
import { ActionDialog, RefMenu } from "@/components/git-graph/menu";
import { RebaseDialog } from "@/components/git-graph/rebase-dialog";
import { PullMenu, StashMenu } from "@/components/git-graph/sidebar";
import { GraphToasts } from "@/components/git-graph/toasts";

/** What opens over the graph: the right-click menus, the dialogs they ask for, and the corner alerts. */
export function GraphOverlays() {
  const g = useGitGraphContext();
  const { graph } = g;
  return (
    <>
      {graph && (
        <RefMenu
          menu={g.menu}
          graph={graph}
          view={g.view}
          onClose={() => g.setMenu(null)}
          onRun={g.runRef}
          onAsk={g.setAsk}
          onRebase={g.setRebaseOnto}
          onBranchHere={g.startNaming}
          onView={g.setView}
          onCompare={(c) => void g.compareWith(c)}
        />
      )}
      <StashMenu menu={g.stashMenu} onClose={() => g.setStashMenu(null)} onRun={g.runRef} onAsk={g.setAsk} onHide={g.hideStashRow} />
      <PullMenu
        menu={g.pullMenu}
        graph={graph}
        onClose={() => g.setPullMenu(null)}
        onCheckout={(ref) => void g.checkout(ref)}
        onPick={g.pick}
      />
      <ActionDialog spec={g.ask} onClose={() => g.setAsk(null)} />
      <GraphToasts toasts={g.toasts} onDismiss={g.dismissToast} />
      <CheckoutAlert alert={g.checkoutAlert} onClose={() => g.setCheckoutAlert(null)} />
      <RebaseDialog
        repoId={g.repoId}
        onto={g.rebaseOnto}
        branch={currentLocalBranch(graph)?.name ?? "HEAD"}
        onClose={() => g.setRebaseOnto(null)}
        onDone={g.rebaseDone}
      />
    </>
  );
}
