# commit-graph-actions Specification

## Purpose

The commit graph's actions are the one place the app changes a repository's git state: the toolbar, the WIP panel, the
right-click menus, double-click checkout and the stash actions, each run only when the user clicks it. This is the
exception to the rule in `repo-safety`.

## Requirements

### Requirement: Only on a click
The system SHALL change a repository from the commit graph only in direct response to the user clicking one of the
actions in this capability, and SHALL NOT run any of them on its own, on a timer, or as part of a task.

#### Scenario: Graph open, nothing clicked
- **WHEN** the commit graph stays open without any action clicked
- **THEN** the repository's branches, HEAD, index, stashes and working tree are unchanged

### Requirement: Refused while a task runs there
Every graph action SHALL be refused with HTTP 409 "A task is running in this repo. Wait for it to finish first." while a
task is running in that repository (as its main repo or one of its other repos), and the repository SHALL be left
unchanged. The one exception is deleting a local branch that isn't checked out: it touches neither HEAD, the index nor
the working tree the task uses, so it SHALL run even while a task is running there.

#### Scenario: Undo during a task
- **WHEN** a task is running in the repo and the user clicks Undo
- **THEN** the server answers 409 and a red alert shows the message
- **AND** HEAD does not move

#### Scenario: Deleting another branch during a task
- **WHEN** a task is running in the repo and the user deletes a local branch that isn't checked out
- **THEN** the branch is deleted and the task keeps running untouched

#### Scenario: Deleting a remote branch during a task
- **WHEN** a task is running in the repo and the user deletes a branch on the remote
- **THEN** the server answers 409 and the remote branch stays

### Requirement: One action at a time per repository
The system SHALL run a repository's graph actions one after another, so a double click never runs an action twice at
once. From the click until its action ends, no queued task SHALL start in that repository; once the last action ends,
waiting tasks SHALL be able to start.

#### Scenario: Task waits for a pull
- **WHEN** the user clicks Pull and a task for the same repo is next in the queue
- **THEN** the task starts only after the pull has finished

### Requirement: Progress while an action runs
While an action runs and the graph is read again afterwards, the graph SHALL show an overlay naming the work
("Pulling…", "Checking out main…", "Committing…"), and the toolbar and right-click menus SHALL be disabled.

#### Scenario: Pull in progress
- **WHEN** the user clicks Pull
- **THEN** an overlay says "Pulling…" until the graph has been read again

### Requirement: Outcome alerts
Each toolbar action, right-click menu action, commit, merge abort, double-click checkout that works, and interactive
rebase SHALL end with an alert in the top-right corner: green with a title like "Pulled main" when it worked, gone after
4 seconds; red with a title like "Pull failed" and git's message when it failed, staying until closed. At most 4 alerts
SHALL show at once, newest at the bottom; closing the graph SHALL clear them.

#### Scenario: Success
- **WHEN** a checkout of `dev` works
- **THEN** a green "Checked out dev" alert shows and disappears after 4 seconds

#### Scenario: Failure
- **WHEN** a push is rejected by the remote
- **THEN** a red "Push failed" alert shows git's message and stays until the user closes it

### Requirement: Undo
The toolbar's Undo SHALL undo the repository's last action read from HEAD's reflog (up to 20 steps back), including
actions done outside the app: a commit is undone by a soft reset (its changes stay staged); a pull, merge, reset,
cherry-pick or revert by `reset --keep` (refusing to overwrite local changes); a checkout by checking out the previous
branch or commit. The button's tooltip SHALL name the step ("Undo commit "msg"").

#### Scenario: Undo a commit
- **WHEN** the last reflog entry is a commit and the user clicks Undo
- **THEN** HEAD moves to its parent and the commit's changes are staged

#### Scenario: Nothing to undo
- **WHEN** the reflog has no undoable step
- **THEN** Undo is disabled with the tooltip "Nothing to undo"

### Requirement: Undo stops at a rebase
Undo SHALL NOT step back over a rebase (a real rebase step or a pull that rebased) and SHALL stop at it; a commit or
merge whose message merely mentions "rebase" SHALL stay undoable.

#### Scenario: After a rebase
- **WHEN** the last reflog entries come from a rebase
- **THEN** Undo offers nothing beyond them

### Requirement: Undo of a created branch
Undoing a branch created in the graph SHALL check out where the user was and delete the branch, only while the branch
still points at the commit it was created on. Undoing later steps first (a commit made on the new branch) SHALL still
lead back to the branch creation step. When the branch has new commits, Undo SHALL refuse with "<name> has new commits;
it was left as it is." and leave HEAD, the checked-out branch and the branch itself where they were.

#### Scenario: Branch with new commits
- **WHEN** the user created `feat/a`, committed on it, then undid twice
- **THEN** the first undo takes the commit back and the second refuses
- **AND** `feat/a` stays and is still checked out

#### Scenario: Branch with nothing new
- **WHEN** the user created `feat/b` from `main` and clicks Undo
- **THEN** `main` is checked out again and `feat/b` is deleted

### Requirement: Redo
Redo SHALL re-apply the last undone step. Undo and Redo's own git commands SHALL be tagged `my-ai-slaves` in the reflog
and never be read back as actions. When the reflog moves for any other reason, the undo
history SHALL be rebuilt from it and the redo steps dropped. If HEAD moved since a step was recorded, Undo or Redo SHALL
refuse with "The repository changed since. Refresh and try again."

#### Scenario: Redo after undo
- **WHEN** the user undoes a commit and clicks Redo
- **THEN** HEAD returns to the commit

#### Scenario: Repo moved on its own
- **WHEN** the user undoes a checkout and then something outside the app checks out another branch
- **THEN** Redo is no longer offered

### Requirement: Pull modes
The toolbar's Pull SHALL run the mode picked in its dropdown, remembered in the browser: Fetch All (`fetch --all
--prune`), Pull (fast-forward if possible, the default), Pull (fast-forward only) or Pull (rebase), on the checked-out
branch, with the repo's committer. The button SHALL read "Fetch" when Fetch All is picked. A pull that moved HEAD SHALL be
undoable.

#### Scenario: Pick fast-forward only
- **WHEN** the user picks "Pull (fast-forward only)" and reopens the app
- **THEN** Pull still runs `pull --ff-only`

#### Scenario: Fetch All
- **WHEN** the mode is Fetch All and the user clicks Fetch
- **THEN** every remote is fetched and pruned and the checked-out branch does not move

### Requirement: Failed pull leaves the repo as it was
A pull that stops on conflicts or fails SHALL be aborted (merge or rebase) so the repository is as it was before. On
conflicts the error SHALL name the files (up to 5, then "and N more") and say the pull was undone.

#### Scenario: Conflicting pull
- **WHEN** the pull would conflict in `a.txt`
- **THEN** HEAD and the working tree are unchanged and a red alert says the pull stopped on a conflict in `a.txt` and was undone

### Requirement: Refused while an operation is in progress
Pull, merge, rebase, checkout, cherry-pick, revert, reset, stash and stash apply SHALL be refused with 409 while a merge,
rebase, cherry-pick or revert is half done in the repository ("Finish or abort it first."), except through the merge
conflicts panel.

#### Scenario: Rebase left in progress outside the app
- **WHEN** a rebase was left in progress and the user picks Merge
- **THEN** the server answers 409 and nothing changes

### Requirement: Toolbar Push
The toolbar's Push SHALL push the checked-out branch to its upstream; with no upstream it SHALL push to `origin` (or the
only remote) under the same name and set it as upstream. Push SHALL be disabled on a detached HEAD, and a repo with no
remote SHALL get "This repo has no remote to push to."

#### Scenario: Branch without upstream
- **WHEN** the checked-out `feat/x` has no upstream and the user clicks Push
- **THEN** it is pushed to `origin/feat/x` and tracks it

### Requirement: Toolbar Branch
The toolbar's Branch SHALL open an inline "enter branch name" field on the checked-out commit's row; Enter SHALL create
the branch there and check it out; Escape, or leaving the field empty, SHALL cancel. An invalid name SHALL be refused
with 400 and an existing name with 409.

#### Scenario: New branch
- **WHEN** the user clicks Branch, types `feat/y` and presses Enter
- **THEN** `feat/y` is created at HEAD and checked out, and a green "Branch created" alert shows

#### Scenario: Name taken
- **WHEN** the name is an existing branch
- **THEN** a red alert says "A branch named <name> already exists."

### Requirement: Toolbar Stash and Pop
Stash SHALL stash every uncommitted change, untracked files included, with the repo's committer, and SHALL be disabled
(refused with "There are no changes to stash.") when there are none. Pop SHALL pop `stash@{0}` and SHALL be disabled
when there is no stash; when the popped changes conflict, git's conflicted files SHALL be left for the user and the stash
kept.

#### Scenario: Stash with an untracked file
- **WHEN** the checkout has a modified and an untracked file and the user clicks Stash
- **THEN** both are stashed and the working tree is clean

### Requirement: Stage and unstage
The WIP panel SHALL offer Stage File and Unstage File on each file (on hover and in the open diff) and Stage All Changes
/ Unstage All Changes, counting deletions and untracked files and taking paths literally. Unstaging a rename SHALL take
both its paths out of the index; in a repo with no commits, unstaging SHALL remove files from the index. Failures SHALL
show in the WIP panel.

#### Scenario: Stage one file
- **WHEN** the user clicks Stage File on `src/a.ts`
- **THEN** only `src/a.ts` moves to Staged files

#### Scenario: Unstage in a new repo
- **WHEN** the repo has no commits and the user clicks Unstage All Changes
- **THEN** every file is back to unstaged and nothing is lost

### Requirement: Commit
The WIP panel's commit box SHALL commit what is staged, as the repo's committer, with a one-line summary (required, at
most 1000 characters; a counter from 72 goes negative past it) and an optional description as the body. Cmd/Ctrl+Enter SHALL commit. The button
SHALL read "Stage Changes to Commit" with nothing staged and "Commit Changes to N Files" otherwise. With nothing staged
the server SHALL refuse with 409. After a commit that leaves nothing uncommitted, the new commit SHALL be selected.

#### Scenario: Commit staged files
- **WHEN** two files are staged and the user writes a summary and clicks "Commit Changes to 2 Files"
- **THEN** a commit with that summary is made by the repo's committer and the unstaged files stay

### Requirement: Commit summary is one line
The server SHALL refuse a commit whose summary contains a line break with 400 "The commit summary is a single line.",
and one whose summary is empty or longer than 1000 characters, before running git.

#### Scenario: Summary with a line break
- **WHEN** a commit request's summary holds two lines
- **THEN** the server answers 400 "The commit summary is a single line." and nothing is committed

### Requirement: Amend and skip hooks
"Amend previous commit" SHALL replace the last commit and prefill its message when the box is empty; it SHALL be refused
when there is no commit yet or a merge is in progress. Commit options' "Skip Git hooks (--no-verify)" SHALL skip the
repo's pre-commit and commit-msg hooks; otherwise hooks run and a failing hook's output SHALL be shown.

#### Scenario: Failing hook
- **WHEN** the repo's pre-commit hook exits non-zero
- **THEN** nothing is committed and the hook's message shows in the WIP panel and a red alert

#### Scenario: Skip hooks
- **WHEN** "Skip Git hooks" is ticked
- **THEN** the commit is made without running the hooks

### Requirement: Right-click menu
Right-clicking a branch label, a branch in the sidebar or a commit row (not the WIP row) SHALL open GitKraken's menu:
Pull, Push, Set Upstream (local branch); Merge, Rebase, Interactive Rebase onto it and Checkout (another branch); Create
branch here, Cherry pick commit, Reset to this commit (soft / mixed / hard), Revert commit; Rename, Delete; copy, view
and compare items (see `commit-graph`); Create tag / annotated tag here. Long branch names SHALL be shortened in the middle.

#### Scenario: Menu on the HEAD commit
- **WHEN** the user right-clicks the checked-out commit
- **THEN** Cherry pick and Reset are disabled, and Merge / Rebase / Checkout are not offered for the checked-out branch

#### Scenario: Delete the checked-out branch
- **WHEN** the user right-clicks the checked-out branch
- **THEN** Delete is disabled

### Requirement: Items left out on purpose
The menus SHALL NOT offer "Create worktree", "Explain Branch Changes" or "Share as Cloud Patch".

#### Scenario: Branch menu
- **WHEN** the user opens the menu on any branch
- **THEN** none of those items appear

### Requirement: Confirmation and form dialogs
Reset, Delete branch, Delete stash, Set Upstream, Rename, tag creation and Edit stash message SHALL open a dialog first;
destructive ones (hard reset, delete) SHALL use a destructive button. A failure SHALL show inside the dialog, which stays
open, as well as in a red alert.

#### Scenario: Hard reset
- **WHEN** the user picks Reset → Hard
- **THEN** a dialog warns it throws away every uncommitted change, and nothing runs until "Reset hard" is clicked

### Requirement: Pull, push and upstream of a branch
Pull on a branch that is not checked out SHALL fast-forward it from its upstream without checking it out (refused when
it has no upstream or cannot fast-forward); on the checked-out branch it SHALL pull fast-forward-if-possible. Push SHALL
push the branch to its upstream, or set one as the toolbar does. Set Upstream SHALL track an existing remote branch, or
push the branch there first when it does not exist yet.

#### Scenario: Upstream not on the remote yet
- **WHEN** the user sets `origin/feat/z` as upstream of `feat/z` and that remote branch doesn't exist
- **THEN** `feat/z` is pushed to origin and tracks `origin/feat/z`

### Requirement: Merge
Merge SHALL merge the picked branch into the checked-out one, always as a merge commit (`--no-ff`, never a
fast-forward), with git's own message for the short name ("Merge branch 'x' into y"), as the repo's committer. It SHALL
resolve the branch by its full ref, never a same-named tag, refuse merging a branch into itself, and be undoable.

#### Scenario: Fast-forward possible
- **WHEN** the branch is directly ahead of HEAD and the user merges it
- **THEN** a two-parent merge commit is created

#### Scenario: Tag with the same name
- **WHEN** a tag and a branch are both named `x` and the user merges `x`
- **THEN** the branch is merged, not the tag

### Requirement: Merge conflicts
A merge that stops on conflicts SHALL be left in progress: a red "Merge stopped on conflicts" alert shows and the WIP row
("// WIP (merging)") is selected. Its panel SHALL read "Merge conflicts detected" (then "All conflicts resolved"), say
which ref is merging into which branch, list Conflicted files (Mark Resolved / Mark All Resolved stage them) and Resolved
files, and prefill the commit box with git's merge message without its comment lines.

#### Scenario: Conflicting merge
- **WHEN** merging `dev` conflicts in `a.txt`
- **THEN** the merge stays in progress and the panel lists `a.txt` under Conflicted files with Mark Resolved

#### Scenario: Stage All keeps conflicts
- **WHEN** a merge has conflicts and the user stages everything else
- **THEN** the conflicted files stay conflicted, and Unstage All keeps the merge and its conflicts

### Requirement: Commit and Merge, Abort Merge
During a merge the panel SHALL offer Commit and Merge, enabled only once no file is conflicted and a summary is written,
which commits the merge; and Abort Merge, which returns the repository to how it was before the merge (refused with 409
when no merge is in progress). Amend SHALL not be offered during a merge.

#### Scenario: Finish the merge
- **WHEN** every conflicted file is marked resolved and the user clicks Commit and Merge
- **THEN** a merge commit with both parents is created and the WIP row disappears

#### Scenario: Abort
- **WHEN** the user clicks Abort Merge
- **THEN** HEAD and the working tree are as before the merge and a green "Merge aborted" alert shows

### Requirement: Merge failure other than conflicts
A merge that fails for any reason other than conflicts SHALL be aborted and shown as a red "Merge Failed" alert with git's
message.

#### Scenario: Local changes in the way
- **WHEN** the merge is refused because local changes would be overwritten
- **THEN** no merge is left in progress and a red "Merge Failed" alert shows git's message

### Requirement: Rebase, cherry-pick and revert abort on conflict
Rebase onto a branch, cherry-pick and revert SHALL run as the repo's committer and, when they stop on a conflict, SHALL
be aborted so the repository is as it was, with an error naming the conflicting files and saying to resolve them outside
the app or queue a task. Cherry-pick and revert of a merge commit SHALL use its first parent. Each SHALL be undoable.

#### Scenario: Conflicting cherry-pick
- **WHEN** a cherry-pick conflicts
- **THEN** it is aborted, HEAD is unchanged and a red alert names the files

### Requirement: Interactive rebase
Interactive Rebase SHALL open a dialog listing the commits that would be replayed, newest on top, each with Pick, Reword
(any text), Squash, Fixup or Drop and up / down moves; nothing SHALL run until Start Rebase. The dialog SHALL refuse a
bottom commit squashed or fixed up, an empty reword, or a plan that no longer matches the branch. A failure SHALL keep
the dialog open with the error and show a red alert.

#### Scenario: Reorder and squash
- **WHEN** the user moves a commit down, squashes another and clicks Start Rebase
- **THEN** the branch is rewritten in that order and a green "Rebased onto <branch>" alert shows

#### Scenario: Nothing to rebase
- **WHEN** the branch has no commits not already on the target
- **THEN** the dialog says "Nothing to rebase" and Start Rebase is disabled

### Requirement: Interactive rebase runs as planned
The interactive rebase SHALL run with `rebase.missingCommitsCheck=error`, so a commit left out of the plan by mistake
stops it, and a reword SHALL change only the message, without running the repo's commit hooks.

#### Scenario: Reword in a repo with a commit-msg hook
- **WHEN** the repo has a commit-msg hook and the user rewords a commit
- **THEN** the commit gets the new message and the hook does not run

### Requirement: Checkout from the menu
Checkout SHALL check out a local branch; for a remote branch it SHALL check out the same-named local branch, or create
one tracking it. A checkout that would overwrite uncommitted changes SHALL be refused with a message naming the files
(up to 10, then "… and N more"); one blocked by unresolved conflicts SHALL say so.

#### Scenario: Remote branch with no local copy
- **WHEN** the user checks out `origin/feat/q` and there is no local `feat/q`
- **THEN** a local `feat/q` tracking `origin/feat/q` is created and checked out

### Requirement: Menu checkout of a remote branch fast-forwards its local branch
When the same-named local branch is strictly behind the remote branch, the menu's Checkout SHALL move it up to the remote
branch and check it out in one step, whether or not it tracks that remote branch (double-click checks tracking first,
see "Remote branch fast-forwards its local branch").

#### Scenario: Local branch behind the remote one
- **WHEN** local `dev` is 2 commits behind `origin/dev` and the user picks Checkout on `origin/dev`
- **THEN** `dev` is moved to `origin/dev`'s commit and checked out

### Requirement: Double-click checkout
Double-clicking a local or remote branch (its label in the graph, its sidebar row, or a pull request whose branch is
here) SHALL check it out; double-clicking the checked-out branch SHALL do nothing. When it cannot be checked out, a
"Can't check out <ref>" alert dialog SHALL give the reason.

#### Scenario: Blocked by local changes
- **WHEN** the user double-clicks `dev` and uncommitted changes would be overwritten
- **THEN** a "Can't check out dev" dialog lists the files and HEAD stays where it was

### Requirement: Remote branch fast-forwards its local branch
Double-clicking a remote branch whose local branch tracks it and is strictly behind it SHALL move the local branch up to
it and check it out in one step, like a pull. When local changes block it, nothing SHALL move and the alert SHALL say why.

#### Scenario: Local main behind origin/main
- **WHEN** local `main` tracks `origin/main`, is 3 commits behind, and the user double-clicks `origin/main`
- **THEN** `main` is checked out at `origin/main`'s commit

### Requirement: Local branch already exists bar
Double-clicking a remote branch whose same-named local branch is at another commit and not just behind it SHALL show a
bar above the graph: "A local 'x' already exists." with a branch-name field and Create Branch Here (a new branch
tracking the remote one, name required), Reset Local to Here (the local branch moved to the remote one and checked out)
and Cancel (also Escape).

#### Scenario: Diverged local branch
- **WHEN** local `main` has commits `origin/main` doesn't and the user double-clicks `origin/main`
- **THEN** the bar appears and nothing changes until a button is clicked

#### Scenario: Reset Local to Here
- **WHEN** the user clicks Reset Local to Here
- **THEN** local `main` points at `origin/main`'s commit and is checked out

### Requirement: Create branch at a commit
"Create branch here" SHALL open the inline name field on that commit's row and create the branch there, checked out.

#### Scenario: Branch at an older commit
- **WHEN** the user creates `hotfix` on an older commit
- **THEN** `hotfix` points at that commit and is checked out

### Requirement: Reset
Reset to this commit SHALL move the checked-out branch to the commit in the picked mode: soft (changes stay staged),
mixed (changes stay unstaged) or hard (uncommitted changes are discarded). Undo SHALL bring the commits back, not the
discarded changes.

#### Scenario: Mixed reset
- **WHEN** the user resets mixed two commits back
- **THEN** the branch points at that commit and the two commits' changes are unstaged in the working tree

### Requirement: Rename and delete branches
Rename SHALL rename a local branch to a valid, unused name. Delete on a local branch SHALL delete it even when unmerged
(its remote copy stays) and SHALL be refused for the checked-out branch; Delete on a remote-only branch SHALL delete it on
the remote (`push --delete`).

#### Scenario: Delete a remote branch
- **WHEN** the user confirms Delete on `origin/old`
- **THEN** `old` is deleted on origin

### Requirement: Tags
Create tag here SHALL create a lightweight tag and Create annotated tag here an annotated tag with a message, at the
commit. An invalid name SHALL be refused with 400 and an existing tag with 409.

#### Scenario: Annotated tag
- **WHEN** the user creates annotated tag `v1.0.0` with a message on a commit
- **THEN** the tag exists at that commit with that message and a green "Tagged v1.0.0" alert shows

### Requirement: Stash menu
Right-clicking a stash in the sidebar or graph SHALL offer Apply Stash, Pop Stash, Delete Stash (after confirming), Edit
stash message (the stash is stored again with the new message, never lost, and moves to the top), Copy stash sha and
Hide (view only, see `commit-graph` › "Hide, Solo and Pin to Left"). An action on a stash that is no longer at its place in the list
SHALL be refused with "The stash list changed. Refresh and try again."

#### Scenario: Edit a stash message
- **WHEN** the user renames `stash@{1}` to "half done"
- **THEN** a stash with the same changes and message "half done" is `stash@{0}` and the old entry is gone

### Requirement: Input checks
The server SHALL refuse with a 4xx error, before running git, any branch, ref or remote name that is empty, starts with
"-" or contains whitespace, any file path that is absolute or starts with "-", and any commit that is not a full hash of
a commit in the repository, so no value can be read by git as an option.

#### Scenario: Option-like path
- **WHEN** a stage request names the path `--all`
- **THEN** the server answers 400 and nothing is staged

### Requirement: Time limits for graph actions
Fetch, pull, push (deleting a remote branch too), committing (hooks included), merge, rebase, cherry-pick, revert, stash,
pop and apply SHALL be stopped and reported as failed after 5 minutes; every other git command of a graph action
(checkout, reset, branches, tags, stage and unstage) after 2 minutes. A stopped action ends with
a red alert like any failure.

#### Scenario: Pull that hangs
- **WHEN** a pull's remote stops answering for more than 5 minutes
- **THEN** the pull is stopped and a red "Pull failed" alert shows the error

### Requirement: Compose commits with AI
The WIP panel's commit box SHALL offer "Compose commits with AI" next to "Commit options", enabled only when at least
one file is staged, no merge is in progress, no file is conflicted, no graph action is running and the AI isn't already
composing in that repo.

#### Scenario: Nothing staged
- **WHEN** the WIP panel shows unstaged files only
- **THEN** "Compose commits with AI" is disabled

#### Scenario: During a merge
- **WHEN** a merge is in progress
- **THEN** "Compose commits with AI" is disabled

### Requirement: Composing runs in the background
Clicking "Compose commits with AI" SHALL run the AI in the background on that repo, outside the queue: no task is
created, nothing is added to the queue or History, and the graph stays open. The CLI SHALL get only a message asking it
to split the staged changes into logical commits, keep unstaged changes uncommitted, and not push, switch branches or
rewrite commits. It SHALL be refused with HTTP 409 while a task runs in the repo or the AI already composes there.

#### Scenario: Compose staged changes
- **WHEN** two files are staged and the user clicks "Compose commits with AI"
- **THEN** the AI commits them, the queue is unchanged and the graph stays open

#### Scenario: Task running in the repo
- **WHEN** a task is running in the repo and the user clicks "Compose commits with AI"
- **THEN** the server answers 409 and nothing runs

### Requirement: Composing uses the repo's account chain
Composing SHALL run on the first usable subscription of the repo's account chain on the repo's machine (hidden,
logged-out and limited ones skipped), as the repo's committer. When a subscription hits a usage limit it SHALL be marked
limited, and when its login is refused it SHALL be skipped, and the next one SHALL be tried. When none can run it, it
SHALL be refused with HTTP 400, and any failure SHALL show inline in the WIP panel.

#### Scenario: First subscription limited
- **WHEN** the chain's first subscription hits a usage limit while composing
- **THEN** it is marked limited and the next subscription in the chain composes the commits

#### Scenario: No subscription available
- **WHEN** every subscription in the repo's chain is limited or logged out
- **THEN** nothing runs and the WIP panel shows why

### Requirement: Graph locked while composing
While the AI composes commits in a repo, the graph SHALL show the overlay "Composing commits with AI…" and every button
in the graph (toolbar, refresh, right-click menus, the WIP panel) SHALL be unclickable until it ends; the graph SHALL
then be read again. Closing and reopening the graph while it composes SHALL show the overlay again. Every other graph
action in that repo SHALL be refused with HTTP 409 while it composes, and no queued task SHALL start in the repo until
it ends.

#### Scenario: Composing in progress
- **WHEN** the user clicks "Compose commits with AI"
- **THEN** the overlay says "Composing commits with AI…" and Pull, Push and Commit can't be clicked
- **AND** once the AI is done the overlay goes away and the new commits show in the graph

#### Scenario: Task waits for composing
- **WHEN** a task for the same repo is next in the queue while the AI composes
- **THEN** the task starts only after composing has ended
