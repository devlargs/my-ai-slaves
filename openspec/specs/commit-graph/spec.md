# commit-graph Specification

## Purpose

The commit graph is a GitKraken-style, read-only view of a repository: every branch's commits drawn in lanes, the
branch / remote / pull request / stash sidebar, each commit's details and diffs, and the uncommitted work. The actions
that change the repository from this view are defined in `commit-graph-actions`.

## Requirements

### Requirement: Opening the commit graph
The system SHALL open a repository's commit graph as a full-window view from the repo's graph button on the Repos page
and from the "Git graph" button of a task's detail view. The Repos page SHALL NOT offer the button for a repo that is
unreachable or has no path on this computer. A cross-repo task's button SHALL offer a menu to pick which of its repos to
open.

#### Scenario: Open from the Repos page
- **WHEN** the user clicks the graph icon on a reachable repo's card
- **THEN** the commit graph opens for that repo, titled with the repo's name
- **AND** the header shows the checked-out branch (or the first 10 characters of the commit when HEAD is detached) and "N commits · all branches", with "N+" when more commits exist

#### Scenario: Unreachable repo
- **WHEN** a repo is unreachable or needs its path set on this computer
- **THEN** its card on the Repos page shows no graph button

#### Scenario: Cross-repo task
- **WHEN** the user clicks "Git graph" on a task with several repos
- **THEN** a menu lists the task's repos and picking one opens that repo's graph

### Requirement: Commits of every branch, paged
The system SHALL list the commits reachable from every local branch, remote branch and tag, newest first in date order,
300 at a time, and a "Load older commits" button SHALL load 300 more, up to 5000 commits: the graph endpoint takes a
limit (default 300) and caps any larger one at 5000. A repository with no commits SHALL show "No commits yet." instead of
an error.

#### Scenario: More commits than one page
- **WHEN** the repository has more than 300 commits
- **THEN** 300 are drawn and a "Load older commits" button sits under the last row
- **AND** clicking it draws the next 300 as well

#### Scenario: Very long history
- **WHEN** the repository has 20,000 commits and the user keeps clicking "Load older commits"
- **THEN** no more than the 5000 newest commits are ever drawn

#### Scenario: Empty repository
- **WHEN** the graph opens for a repository without commits
- **THEN** it shows "No commits yet."

### Requirement: Reading the graph never changes the repository
The system SHALL read the graph, branches, stashes, commit details, comparisons and uncommitted changes with read-only
git commands that neither change the repository nor refresh or lock its index, so an agent working in the same checkout
is never disturbed. For a repo on an SSH host the same reads SHALL run on that host, as defined in `remote-repos`.

#### Scenario: Index left untouched
- **WHEN** the graph, the WIP files and a commit's details are read while a task's agent works in the checkout
- **THEN** `.git/index` is not rewritten and no `index.lock` is taken

### Requirement: Lane layout
The system SHALL draw each commit as a mark on a lane like `git log --graph`: a commit continues its first child's lane,
lines from other children converge into it, its first parent keeps its lane and other parents open or join lanes. Lane
colours SHALL cycle through a fixed palette. A commit whose parent is outside the loaded page SHALL still get a line down.

#### Scenario: Merge commit
- **WHEN** a merge commit with two parents is drawn
- **THEN** its first parent continues on its lane and a line in another colour leads to the second parent's lane
- **AND** the merge's mark has a dashed ring and its subject is shown muted

#### Scenario: Parent not loaded
- **WHEN** the oldest loaded commit has a parent beyond the loaded page
- **THEN** a line still runs down from its mark

### Requirement: Graph rows
Each row SHALL show the commit's branch and tag labels, its graph mark, its subject, author, relative date (full date on
hover) and short hash. The checked-out commit's row SHALL carry a coral edge and wash, a halo around its mark and a bold
subject. Clicking a row SHALL select it (clicking it again clears the selection). Scrolling a long graph SHALL stay
smooth (see `ui-shell` for long lists).

#### Scenario: Checked-out commit
- **WHEN** the graph is drawn
- **THEN** the row of the commit HEAD points to is highlighted with the coral edge and its subject is bold

#### Scenario: Toggle selection
- **WHEN** the user clicks a selected row
- **THEN** the selection is cleared

### Requirement: Branch and tag labels
The system SHALL show a branch once per commit even when it exists locally and on remotes, marked with a laptop icon
for local and a cloud icon for remote copies. The checked-out branch SHALL be a solid coral label with a check mark; a
tag SHALL be a quiet outlined label with a tag icon; a detached HEAD SHALL be labelled "HEAD". A row SHALL show the first
label (plus a tag when present) and "+n" for the rest, listed on hover. Remote `HEAD` pointers SHALL NOT be shown.

#### Scenario: Local and remote branch on one commit
- **WHEN** `main` and `origin/main` point at the same commit
- **THEN** one `main` label is shown with both the laptop and the cloud icon

#### Scenario: Many labels
- **WHEN** a commit has four branch labels
- **THEN** the first is shown followed by "+3", whose tooltip names the other three

### Requirement: Resizable columns
The columns Branch / tag, Graph, Author, Date and Commit SHALL be resizable by dragging their edge, within fixed limits;
the commit message takes the remaining width. Double-clicking an edge SHALL reset that column to its default. Widths
SHALL be remembered in the browser across repos and restarts. The Graph column SHALL fit the lanes (between 56 and
240 px) until it is resized.

#### Scenario: Resize and remember
- **WHEN** the user drags the Author column wider and reopens the graph of another repo
- **THEN** the Author column keeps the new width

#### Scenario: Reset a column
- **WHEN** the user double-clicks the Date column's edge
- **THEN** the Date column returns to its default width

### Requirement: Columns by window width
The Author column SHALL show only in extra-wide windows, the Commit (hash) column only in the widest, and the Date
column only from the `lg` width up.

#### Scenario: Medium window
- **WHEN** the window is between `lg` and `xl` wide
- **THEN** the rows show branch labels, graph, subject and date, without author or hash

### Requirement: Date dividers
The system SHALL draw a divider line and a label on the first row of each new date bucket: "today", "yesterday",
"N days ago", "last week", "N weeks ago", "last month", "N months ago", "last year", "N years ago", counted in local
calendar days. Rows without a date (the WIP row) SHALL never get a divider nor break a bucket.

#### Scenario: Commits from two days
- **WHEN** the newest commits are from today and the next ones from yesterday
- **THEN** the first row is labelled "today" and the first of yesterday's rows gets a line and "yesterday"

### Requirement: Branch sidebar
The sidebar SHALL list Local branches and Remote branches (grouped by remote), each as a collapsible folder tree split on
"/", with counts and "Viewing N". The checked-out branch SHALL be marked with a check; a local branch SHALL show how far
it is ahead (↑) or behind (↓) its upstream, or "gone" when its upstream was deleted. A branch whose tip is older than the
loaded commits SHALL be dimmed with a tooltip saying to load older commits.

#### Scenario: Branch ahead of upstream
- **WHEN** local `feat/x` is 2 commits ahead and 1 behind its upstream
- **THEN** it is listed under a `feat` folder with "2↑ 1↓"

#### Scenario: Upstream gone
- **WHEN** a local branch's upstream no longer exists on the remote
- **THEN** the branch shows "gone"

### Requirement: Sidebar selection and filter
Clicking a branch in the sidebar SHALL select its tip commit and scroll the graph to it. A filter box SHALL narrow the
branches, pull requests (by title, branch or "#number") and stashes shown in the sidebar.

#### Scenario: Pick a branch
- **WHEN** the user clicks `origin/dev` in the sidebar
- **THEN** the commit it points to is selected and scrolled into view

#### Scenario: Filter
- **WHEN** the user types "fix" in the filter
- **THEN** only branches, pull requests and stashes matching "fix" remain, and an empty group says "No match."

### Requirement: Pull Requests group
The sidebar SHALL list the repository's open GitHub pull requests (up to 100, highest number first), read-only,
through `gh` as defined in `github-issues` › "GitHub access only through the gh CLI login". The list SHALL be read when
the graph opens, from the group's refresh button and from the graph's Refresh, and SHALL NOT be polled. Drafts SHALL get a draft icon, approved ones a green icon, and the tooltip SHALL
give branch → base, author and review state.

#### Scenario: Not a GitHub repo
- **WHEN** origin is not on GitHub
- **THEN** the group shows "Not a GitHub repo"

#### Scenario: gh not logged in
- **WHEN** the `gh` CLI is missing or logged out
- **THEN** the group shows "GitHub CLI not found. Install it and run gh auth login." or "Log in with gh auth login."

#### Scenario: No polling
- **WHEN** the graph stays open for an hour
- **THEN** the pull request list is not read again until a refresh is clicked

### Requirement: Picking a pull request
Clicking a pull request SHALL select its branch: the local branch of its head name, else origin's remote branch (any
remote's when there is no origin). When the branch is not fetched, or the pull request comes from a fork, clicking SHALL
open it on GitHub instead. Its right-click menu SHALL offer Open pull request on GitHub, Show branch in graph and
Checkout (when the branch is here), Copy link to pull request and Copy branch name.

#### Scenario: Branch fetched
- **WHEN** the user clicks a pull request whose head branch exists locally
- **THEN** the local branch's tip commit is selected in the graph

#### Scenario: Fork
- **WHEN** the user clicks a pull request from a fork
- **THEN** it opens on GitHub in the browser

### Requirement: GitHub button
The toolbar SHALL show a GitHub button when origin is a GitHub repository, opening `https://github.com/<owner>/<name>`
in the browser.

#### Scenario: GitHub origin
- **WHEN** origin is `git@github.com:acme/app.git`
- **THEN** a GitHub button opens `https://github.com/acme/app`

#### Scenario: Other host
- **WHEN** origin is not on GitHub
- **THEN** no GitHub button is shown

### Requirement: Commit details panel
Selecting a commit SHALL show its details: short hash (click to copy), subject and body, author with authored date,
"committed by" when the committer differs, parent hashes that jump to the parent when clicked, and the files it changed.
A merge commit SHALL note that changes are shown against its first parent. A root commit SHALL show its files as added.
A commit's details SHALL be read from the repository once and shown again without re-reading until Refresh.

#### Scenario: Jump to a parent
- **WHEN** the user clicks a parent hash in the details
- **THEN** the parent is selected and scrolled into view

#### Scenario: Merge commit details
- **WHEN** a merge commit is selected
- **THEN** its files are those it brought in relative to its first parent, and the panel says so

### Requirement: Co-authors
The details panel SHALL list a commit's `Co-authored-by: Name <email>` trailers as "Co-authors", each email once
(case-insensitive) in message order, each shown with initials (and a picture when avatars are on) and its name and email
on hover.

#### Scenario: Two trailers
- **WHEN** a commit message ends with two `Co-authored-by:` trailers for different emails
- **THEN** the panel shows "Co-authors:" with two marks

### Requirement: File diffs
The file list SHALL be shown as full paths or as a folder tree (Path / Tree toggle), each file marked added, modified,
deleted, renamed, copied or type changed. Clicking a file SHALL open its diff in place of the graph with "Graph" (back),
"n / total", Previous and Next. A file over the size limit SHALL say it is too large to show, and a file without text
changes SHALL say so.

#### Scenario: Step through files
- **WHEN** the user opens the first file of a commit and clicks Next
- **THEN** the second file's diff is shown and the counter reads "2 / N"

#### Scenario: Oversized patch
- **WHEN** a commit's patch is over the size limit
- **THEN** the file where it was cut shows "Too large to show" and the earlier files show in full

### Requirement: Compare a commit with the working directory
The right-click menu SHALL offer "Compare commit against working directory", which shows, read-only, the tracked files
that differ between that commit and the working directory, with their diffs, until closed.

#### Scenario: Compare
- **WHEN** the user picks Compare on an older commit
- **THEN** a "Compare <hash> ↔ working directory" panel lists the differing files and each opens as a diff

### Requirement: Copy from the menu
The right-click menu SHALL offer Copy commit sha and, on a branch, Copy branch name, which copy to the clipboard and
change nothing.

#### Scenario: Copy sha
- **WHEN** the user picks Copy commit sha
- **THEN** the full commit hash is on the clipboard

### Requirement: WIP row
When the checkout has uncommitted changes (untracked files included) or a merge in progress, the graph SHALL show a
"// WIP" row on top ("// WIP (merging)" during a merge), joined to the checked-out commit by a dotted line, with counts of
conflicted, modified, added and deleted files. Selecting it SHALL show the conflicted, unstaged and staged files with
their diffs, read again whenever the graph is.

#### Scenario: Uncommitted edits
- **WHEN** the checkout has one modified and one untracked file
- **THEN** a "// WIP" row shows 1 modified and 1 added, dotted down to the checked-out commit

#### Scenario: Clean checkout
- **WHEN** nothing is uncommitted and no merge is in progress
- **THEN** no WIP row is shown

### Requirement: Stashes drawn in the graph
Each stash SHALL be drawn as a dashed box mark above the commit it was made on, placed among the commits by date, with a
dotted line down to that commit. A plain stash's row SHALL read "WIP on <branch>", otherwise its message. A stash whose
commit is not loaded or not shown, or that is hidden, SHALL NOT be drawn. A stash's internal commits SHALL NOT be drawn.

#### Scenario: Stash on main
- **WHEN** the user stashed changes on `main`
- **THEN** a "WIP on main" row with a box mark sits above main's commit, dotted down to it

### Requirement: Stashes group and preview
The sidebar's Stashes group SHALL list stashes (git's "WIP on x: " / "On x: " prefix removed) with a count, and a
"N hidden · Show" line when some are hidden. Clicking a stash in the sidebar or the graph SHALL select it and open its
first file's diff; the details panel SHALL be labelled "Stash". A stash made with untracked files SHALL list them as
added files with their contents.

#### Scenario: Preview a stash with untracked files
- **WHEN** the user clicks a stash made with `git stash -u`
- **THEN** its first file's diff opens and its untracked files are listed as added

### Requirement: Author marks and avatars
Each commit mark SHALL show the author's initials (first name's letter plus the last word's, one letter for a one-word
name, "?" for none) in a ring of the lane's colour. Avatars SHALL be off by default; with Settings' author avatars on,
the author's picture, fetched through the app's own server as defined in `security`, SHALL cover the initials, which stay
when there is no picture.

#### Scenario: Avatars off
- **WHEN** author avatars are off
- **THEN** "Ralph Largo" commits show "RL" and no image is requested

#### Scenario: Avatars on
- **WHEN** author avatars are on and the author has a picture
- **THEN** the picture, fetched through the app's own server, is drawn over the initials

#### Scenario: No picture found
- **WHEN** avatars are on and the server finds no picture for the author (`security` › "Avatar lookup order")
- **THEN** the mark keeps the initials

### Requirement: Hide, Solo and Pin to Left
The branch menu SHALL offer Hide / Show, Solo / Unsolo and Pin to Left / Unpin from Left (branch and its remote
copies), and the stash menu Hide. These SHALL only change the view, remembered per repo on this computer. Hiding draws
the commits still reachable from the shown branches, tags and HEAD; soloing draws only those of the soloed branches;
a pinned branch keeps the leftmost lane. The sidebar SHALL mark hidden and pinned branches and offer "Show all" /
"Unsolo all".

#### Scenario: Solo a branch
- **WHEN** the user picks Solo on `feat/x`
- **THEN** only commits reachable from `feat/x` are drawn and the other branches are marked hidden in the sidebar
- **AND** reopening the graph later keeps the solo

#### Scenario: Hide a stash
- **WHEN** the user picks Hide on a stash
- **THEN** it disappears from the sidebar and graph, the repository's stash list is unchanged, and "1 hidden · Show" appears

#### Scenario: Pin to Left
- **WHEN** the user pins `main` to the left
- **THEN** `main`'s commits are drawn on the leftmost lane

### Requirement: Refresh
The Refresh button SHALL read the graph, the pull requests and the commit details again. Closing the
graph SHALL reset its selection, paging, menus and alerts.

#### Scenario: Refresh after outside changes
- **WHEN** a commit is made outside the app and the user clicks Refresh
- **THEN** the new commit appears in the graph

### Requirement: Refresh on changes made outside the app
While a local repo's commit graph is open, the graph SHALL be read again on its own shortly after the repository's git
state changes outside the app (a commit, checkout, pull, branch, tag or stash from a terminal, another tool or a task's
agent); a burst of changes SHALL cause one re-read. Only the repository's git data SHALL be watched, never its working
tree, once per repo, and only while a graph of it is open. The pull request list is not re-read this way.

#### Scenario: Commit made in a terminal
- **WHEN** the graph of `app` is open and the user commits in `app` from a terminal
- **THEN** the new commit appears in the graph without clicking Refresh

#### Scenario: Build output in the working tree
- **WHEN** a build writes thousands of files in the working tree while the graph is open
- **THEN** the graph is not read again because of it

#### Scenario: Graph closed
- **WHEN** no commit graph of `app` is open
- **THEN** nothing in `app` is watched

#### Scenario: SSH repo
- **WHEN** the graph of a repo on an SSH host is open and its branch moves on the server
- **THEN** the graph shows it the next time its window becomes the active one, or on Refresh

### Requirement: Refresh when the window comes back
The open graph SHALL be read again whenever its window becomes the active one, which also covers edited files and repos
on an SSH host (which are not watched). No automatic re-read SHALL start while one of the graph's own actions runs; the
action reads the graph again when it ends. A hidden repo's graph gets no automatic updates (see `visibility`).

#### Scenario: Back to the window
- **WHEN** the user edits a file in an editor and switches back to the app with the graph open
- **THEN** the WIP row shows the edit

### Requirement: Narrow windows
Below the `lg` width the graph SHALL show one pane at a time, chosen with Branches / Graph / Details tabs. Picking a
branch or stash SHALL switch to the Graph pane, picking a commit to the Details pane, and opening a file to the Graph
pane where its diff shows. The toolbar SHALL scroll sideways instead of wrapping.

#### Scenario: Pick a commit on a phone-width window
- **WHEN** the window is 360 px wide and the user taps a commit row
- **THEN** the Details tab becomes active and shows that commit

### Requirement: Loaded avatars are kept by the page
With author avatars on, the page SHALL keep each picture it has loaded, and each "no picture" answer, while it stays
open. A mark drawn again (scrolling, a graph refresh, coming back to the page) SHALL show a loaded picture at once,
without the initials flashing first and without asking the server again; a picture SHALL be requested once however
many marks show it. A "no picture" answer or a failed request SHALL be asked again only after a few minutes.

#### Scenario: Scrolling back to a loaded picture
- **WHEN** a commit whose author's picture has loaded scrolls out of view and back in
- **THEN** its mark shows the picture in its first frame and no avatar request is made

#### Scenario: Author without a picture redrawn
- **WHEN** the server answered "no picture" for an author and their commits are drawn again a minute later
- **THEN** the marks keep the initials and no avatar request is made

### Requirement: Commit body as markdown
The details panel SHALL render a commit's body as markdown the same way the task view renders replies (tables, lists,
links, code; no raw HTML, no remote images; text too complex to parse is shown plain).

#### Scenario: Markdown body
- **WHEN** a commit's body holds a markdown table of package updates with links
- **THEN** the panel shows a table with clickable links, not the raw pipes and brackets

### Requirement: Outside-change re-reads wait for an active window
While the window is not active, a re-read caused by a change outside the app (see "Refresh on changes made outside the
app") SHALL wait, and the graph SHALL be read once when the window becomes active again.

#### Scenario: Changes while in the background
- **WHEN** the graph of `app` is open in a window that isn't active and a task's agent commits five times
- **THEN** the graph isn't read until the window is active again, and then once
