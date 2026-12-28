# Design

- **Answered is derived, not stored.** `needs-review` stays the stored status and the app shows it as Answered when the
  task's mode is Ask or Plan. A new value in the queue file would make an older build sharing the folder reject it.
  Existing tasks get the right label at once.
- **The task's mode must be the mode of its last run.** It already is, except after a queued reply with another mode is
  cancelled and after Back to queue (which used the first mode). Both now take the mode of the last run started, read
  from the activity log; the "cancelled" entry records it.
- **One dropdown component** (`components/filter-select/`) on the existing Radix dropdown menu, which stays open while
  ticking and brings arrow keys and typing to find an item. `RepoFilter` wraps it for both pages. Nothing ticked = all.
- **Repo options** are the repos that have tasks in that list, with counts, so removed repos stay findable in History and
  unused ones don't fill the menu. History's come with each page of `GET /api/history` (`repos`), after hiding.
- **Latest stays exclusive with Status** (its current rule) but combines with Repo.
