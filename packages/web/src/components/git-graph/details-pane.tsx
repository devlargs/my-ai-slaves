import { CommitPanel, ComparePanel, WipPanel } from "@/components/git-graph/details";
import { useGitGraphContext } from "@/components/git-graph/git-graph-context";
import { WIP } from "@/components/git-graph/layout";

/** The right pane: the comparison, the WIP row's changes, or the selected commit's (or stash's) details. */
export function DetailsPane() {
  const g = useGitGraphContext();
  const { compare, current, selected, setPane } = g;
  return (
    <>
      {!current && !compare && (
        <p className="flex items-center justify-center p-6 text-center text-[13px] text-muted-foreground lg:hidden">
          Pick a commit in the graph to see what it changed.
        </p>
      )}
      {compare && (
        <ComparePanel
          result={compare}
          openFile={g.compareFile}
          onOpenFile={(path) => {
            g.setCompareFile(path);
            setPane("graph");
          }}
          onClose={() => {
            g.setCompare(null);
            g.setCompareFile(null);
          }}
        />
      )}
      {!compare && current && selected === WIP && (
        <WipPanel
          repoId={g.repoId}
          headCommit={current.parents[0] ?? null}
          changes={g.wip}
          error={g.wipActionError ?? g.wipError}
          busy={g.wipBusy}
          openFile={g.wipFile}
          onOpenFile={(section, path) => {
            g.setWipFile({ section, path });
            setPane("graph");
          }}
          onStage={(files) => void g.stageFiles(true, files)}
          onUnstage={(files) => void g.stageFiles(false, files)}
          onCommit={g.commitStaged}
          onAbortMerge={() => void g.abortMerge()}
          onComposeCommits={g.composeCommits}
        />
      )}
      {!compare && current && selected !== WIP && (
        <CommitPanel
          commit={current}
          kind={g.selectedStash ? "Stash" : "Commit"}
          detail={g.detail}
          error={g.detailError}
          openFile={g.openFile}
          onOpenFile={(path) => {
            g.setOpenFile(path);
            setPane("graph");
          }}
          onJump={g.jump}
          avatars={g.avatars}
        />
      )}
    </>
  );
}
