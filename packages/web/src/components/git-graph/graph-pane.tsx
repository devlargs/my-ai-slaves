import { CommitList } from "@/components/git-graph/commit-list";
import { CommitFileView } from "@/components/git-graph/details";
import { useGitGraphContext } from "@/components/git-graph/git-graph-context";
import { WIP_LABEL } from "@/components/git-graph/git-graph.types";
import { wipFileActionLabel, wipPatch } from "@/components/git-graph/git-graph.utils";
import { WIP } from "@/components/git-graph/layout";

/** The middle pane: the graph, or an open file's diff in its place (a comparison's, the WIP row's or a commit's). */
export function GraphPane() {
  const g = useGitGraphContext();
  const { compare, compareFile, selected, wip, wipFile, openFile, detail } = g;
  if (compare && compareFile) {
    return (
      <CommitFileView
        files={compare.files}
        patch={compare.patch}
        truncated={compare.truncated}
        path={compareFile}
        label={`${compare.hash.slice(0, 7)} ↔ working directory`}
        onBack={() => g.setCompareFile(null)}
        onOpen={g.setCompareFile}
      />
    );
  }
  if (selected === WIP && wipFile && wip) {
    return (
      <CommitFileView
        files={wip[wipFile.section]}
        patch={wipPatch(wip, wipFile.section)}
        truncated={wip.truncated}
        path={wipFile.path}
        label={WIP_LABEL[wipFile.section]}
        action={{
          label: wipFileActionLabel(wipFile.section),
          disabled: g.wipBusy,
          onClick: (f) => void g.stageFiles(wipFile.section !== "staged", [f]),
        }}
        onBack={() => g.jump(WIP)}
        onOpen={(path) => g.setWipFile({ section: wipFile.section, path })}
      />
    );
  }
  if (openFile && detail) {
    return (
      <CommitFileView
        files={detail.files}
        patch={detail.patch}
        truncated={detail.truncated}
        path={openFile}
        onBack={() => g.jump(detail.hash)}
        onOpen={g.setOpenFile}
      />
    );
  }
  return <CommitList />;
}
