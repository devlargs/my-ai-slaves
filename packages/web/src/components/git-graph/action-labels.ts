// The words the graph shows for a git action: while it runs, and once it's done.

/** What the graph's loading overlay says while a toolbar or menu action runs. */
export function workingLabel(action: { op: string; ref?: string; branch?: string; name?: string; pop?: boolean } | string): string {
  if (typeof action === "string") {
    const verbs: Record<string, string> = {
      undo: "Undoing",
      redo: "Redoing",
      pull: "Pulling",
      push: "Pushing",
      stash: "Stashing changes",
      pop: "Popping stash",
      branch: "Creating branch",
      commit: "Committing",
    };
    return `${verbs[action] ?? "Working"}…`;
  }
  const on = (verb: string, what: string | undefined) => (what ? `${verb} ${what}…` : `${verb}…`);
  switch (action.op) {
    case "checkout":
      return on("Checking out", action.ref);
    case "merge":
      return on("Merging", action.ref);
    case "merge-abort":
      return "Aborting merge…";
    case "rebase":
    case "interactive-rebase":
      return on("Rebasing onto", action.ref);
    case "pull":
      return on("Pulling", action.branch);
    case "push":
      return on("Pushing", action.branch);
    case "create-branch":
      return on("Creating branch", action.name);
    case "delete-branch":
      return on("Deleting", action.ref);
    case "rename-branch":
      return on("Renaming", action.branch);
    case "cherry-pick":
      return "Cherry-picking…";
    case "revert":
      return "Reverting…";
    case "reset":
      return "Resetting…";
    case "stash-save":
      return "Stashing changes…";
    case "stash-apply":
      return action.pop ? "Popping stash…" : "Applying stash…";
    case "stash-drop":
      return "Deleting stash…";
    default:
      return "Working…";
  }
}

/** The corner alert's title once an action is done: "Pulled main" when it worked, "Pull failed" when it didn't. */
export function outcomeLabel(
  action: { op: string; ref?: string; branch?: string; name?: string; pop?: boolean; mode?: string } | string,
  ok: boolean,
): string {
  const done = (verb: string, what?: string) => (what ? `${verb} ${what}` : verb);
  if (typeof action === "string") {
    const labels: Record<string, [string, string]> = {
      undo: ["Undone", "Undo failed"],
      redo: ["Redone", "Redo failed"],
      pull: ["Pulled", "Pull failed"],
      push: ["Pushed", "Push failed"],
      stash: ["Changes stashed", "Stash failed"],
      pop: ["Stash popped", "Pop failed"],
      branch: ["Branch created", "Couldn't create branch"],
      commit: ["Committed", "Commit failed"],
    };
    const pair = labels[action];
    return pair ? pair[ok ? 0 : 1] : ok ? "Done" : "Failed";
  }
  const pick = (success: string, failure: string) => (ok ? success : failure);
  switch (action.op) {
    case "checkout":
      return pick(done("Checked out", action.ref), "Checkout failed");
    case "merge":
      return pick(done("Merged", action.ref), "Merge Failed");
    case "merge-abort":
      return pick("Merge aborted", "Couldn't abort the merge");
    case "rebase":
    case "interactive-rebase":
      return pick(done("Rebased onto", action.ref), "Rebase failed");
    case "pull":
      return pick(done("Pulled", action.branch), "Pull failed");
    case "push":
      return pick(done("Pushed", action.branch), "Push failed");
    case "set-upstream":
      return pick(done("Upstream set for", action.branch), "Couldn't set the upstream");
    case "create-branch":
      return pick(done("Created branch", action.name), "Couldn't create branch");
    case "delete-branch":
      return pick(done("Deleted", action.ref), "Delete failed");
    case "rename-branch":
      return pick(done("Renamed to", action.name), "Rename failed");
    case "cherry-pick":
      return pick("Cherry-picked", "Cherry-pick failed");
    case "revert":
      return pick("Reverted", "Revert failed");
    case "reset":
      return pick(action.mode ? `Reset (${action.mode})` : "Reset", "Reset failed");
    case "tag":
      return pick(done("Tagged", action.name), "Couldn't create tag");
    case "stash-save":
      return pick("Changes stashed", "Stash failed");
    case "stash-apply":
      return action.pop ? pick("Stash popped", "Pop failed") : pick("Stash applied", "Apply failed");
    case "stash-drop":
      return pick("Stash deleted", "Delete failed");
    case "stash-rename":
      return pick("Stash message saved", "Couldn't edit the stash message");
    default:
      return ok ? "Done" : "Failed";
  }
}
