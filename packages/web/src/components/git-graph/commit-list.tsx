import { Loader2Icon } from "lucide-react";
import { CommitRow } from "@/components/git-graph/commit-row";
import { useGitGraphContext } from "@/components/git-graph/git-graph-context";
import { listHeight } from "@/components/git-graph/git-graph.utils";
import { GraphHeader } from "@/components/git-graph/header";
import { PAGE, ROW } from "@/components/git-graph/layout";
import { LocalExistsBar } from "@/components/git-graph/local-exists-bar";
import { BranchNameInput } from "@/components/git-graph/rows";
import { Button } from "@/components/ui/button";

/** The graph itself: column headers and the rows scrolled into view (drawn lazily), with "Load older commits" under them. */
export function CommitList() {
  const g = useGitGraphContext();
  const { localExists, naming, acting, cols, rows, first, last } = g;
  const more = g.graph?.more ?? false;
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-rule bg-surface">
      {localExists && (
        <LocalExistsBar
          key={localExists.ref}
          name={localExists.name}
          busy={acting !== null}
          onCreate={(as) => void g.checkout(localExists.ref, { as })}
          onReset={() => void g.checkout(localExists.ref, { reset: true })}
          onCancel={() => g.setLocalExists(null)}
        />
      )}
      <GraphHeader widths={cols} graphWidth={g.graphWidth} onResize={g.resizeColumn} />
      <div ref={g.scroller} className="min-h-0 flex-1 overflow-y-auto" onScroll={(e) => g.setScrollTop(e.currentTarget.scrollTop)}>
        <div className="relative" style={{ height: listHeight(rows.length, more) }}>
          {rows.slice(first, last).map((row, n) => (
            <CommitRow key={row.commit.hash} row={row} i={first + n} />
          ))}
          {naming && (
            <div className="absolute left-0 z-10 flex items-center bg-surface px-2" style={{ top: g.namingRow * ROW, height: ROW, width: cols.ref }}>
              <BranchNameInput
                busy={acting === "branch" || acting === "ref"}
                onSubmit={(name) =>
                  void (naming.at ? g.runRef({ op: "create-branch", name, commit: naming.at }) : g.act("branch", name))
                }
                onCancel={() => g.setNaming(null)}
              />
            </div>
          )}
          {more && (
            <div className="absolute inset-x-0 flex justify-center" style={{ top: rows.length * ROW + 8 }}>
              <Button size="sm" variant="outline" disabled={g.loading} onClick={() => g.setLimit((n) => n + PAGE)}>
                {g.loading && <Loader2Icon className="animate-spin" />} Load older commits
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
