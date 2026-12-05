# Design

`QueueService.queueDraft(id)` builds the same `CreateTaskRequest` the composer sends for a loaded draft (message,
repo, other repos and their prompts, saved and repo prompts, attachment ids, account, model, effort, mode,
skills) with `replacesDraft: id`, and calls `create`. So every check and the replacing behaviour stay in one
place: the draft's issue source carries over, its files stay in use, and the new task goes to the back of the
queue. A task that is not a draft answers 409 "… is not a draft." before anything else.

The row button sits with the other row actions (above Discard), stops the click from opening the draft, and
shows the server's refusal the way other row actions do (`attempt`). The draft loaded in the
composer has no row button: the composer may hold unsaved edits, and its own Queue sends those.
