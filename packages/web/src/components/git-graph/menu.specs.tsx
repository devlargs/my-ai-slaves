import type { ActionSpec, RefMenuModel, RunRefAction } from "@/components/git-graph/menu.types";

/** The dialogs the right-click menu asks through before it runs something. */

export function resetSpec(m: RefMenuModel, mode: "soft" | "mixed" | "hard", onRun: RunRefAction): ActionSpec {
  const { here, short } = m;
  return {
    title: `Reset ${here} to ${short} (${mode})`,
    description:
      mode === "hard" ? (
        <>Moves {here} to this commit and <b>throws away</b> every uncommitted change. Undo brings the commits back, not the changes.</>
      ) : mode === "mixed" ? (
        <>Moves {here} to this commit. The changes of the commits after it stay in your files, unstaged.</>
      ) : (
        <>Moves {here} to this commit. The changes of the commits after it stay staged.</>
      ),
    confirmLabel: `Reset ${mode}`,
    destructive: mode === "hard",
    run: async () => onRun({ op: "reset", commit: m.target.commit, mode }, true),
  };
}

export function upstreamSpec(m: RefMenuModel, branch: string, onRun: RunRefAction): ActionSpec {
  return {
    title: `Set upstream for ${branch}`,
    description: "Pick a remote branch to track. A branch that isn't on the remote yet is pushed there.",
    fields: [{ key: "upstream", label: "Upstream", initial: m.local?.upstream ?? `${m.defaultRemote}/${branch}`, options: m.remoteRefs }],
    confirmLabel: "Set Upstream",
    run: async (v) => onRun({ op: "set-upstream", branch, upstream: v.upstream! }, true),
  };
}

export function renameSpec(branch: string, onRun: RunRefAction): ActionSpec {
  return {
    title: `Rename ${branch}`,
    fields: [{ key: "name", label: "New name", initial: branch }],
    confirmLabel: "Rename",
    run: async (v) => onRun({ op: "rename-branch", branch, name: v.name! }, true),
  };
}

export function deleteSpec(name: string, remoteOnly: boolean, onRun: RunRefAction): ActionSpec {
  return {
    title: `Delete ${name}`,
    description: remoteOnly ? (
      <>Deletes the branch on the remote (<span className="font-mono">git push --delete</span>). Everyone loses it.</>
    ) : (
      <>Deletes the local branch, even when it has commits that aren't merged anywhere. Its remote copy stays.</>
    ),
    confirmLabel: "Delete",
    destructive: true,
    run: async () => onRun({ op: "delete-branch", ref: name, remote: remoteOnly }, true),
  };
}

export function tagSpec(m: RefMenuModel, onRun: RunRefAction): ActionSpec {
  return {
    title: `Create tag at ${m.short}`,
    fields: [{ key: "name", label: "Tag name", placeholder: "v1.0.0" }],
    confirmLabel: "Create Tag",
    run: async (v) => onRun({ op: "tag", name: v.name!, commit: m.target.commit }, true),
  };
}

export function annotatedTagSpec(m: RefMenuModel, onRun: RunRefAction): ActionSpec {
  return {
    title: `Create annotated tag at ${m.short}`,
    fields: [
      { key: "name", label: "Tag name", placeholder: "v1.0.0" },
      { key: "message", label: "Message", multiline: true },
    ],
    confirmLabel: "Create Tag",
    run: async (v) => onRun({ op: "tag", name: v.name!, commit: m.target.commit, message: v.message }, true),
  };
}
