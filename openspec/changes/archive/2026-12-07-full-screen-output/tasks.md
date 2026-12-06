# Tasks

## 1. Full-screen output

- [x] 1.1 Add a "Full screen" / "Exit full screen" button to the `LiveOutput` toolbar that turns the panel into a fixed overlay filling the window; verify in the running app (task detail and History) that the output fills the window and keeps its scroll position
- [x] 1.2 Close full screen on Esc (listener only while open, ignoring already-handled Esc) and when the task changes; verify in the running app
- [x] 1.3 Centre the output column in full screen with Full view off; verify at a wide and a 320 px window
- [x] 1.4 Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`, all passing

## Workflow follow-up

- Archive the change, validate specs with `openspec validate --all --strict`, commit and push to main.
