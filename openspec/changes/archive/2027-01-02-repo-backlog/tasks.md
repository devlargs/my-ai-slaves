## 1. Server

- [x] 1.1 Optional `backlog` field on tasks and `POST /api/tasks/:id/backlog`
- [x] 1.2 Name backlog items and the Backlogs tab when removing a repo is refused
- [x] 1.3 Tests: add, refuse, move back, queue file left without the field

## 2. Web

- [x] 2.1 "Add to backlog" on a draft's row; backlog left out of the Queue page's list and counts
- [x] 2.2 Backlogs tab with its count, empty state, "Move to drafts" and Discard
- [x] 2.3 Tests for the pure parts

## 3. Verify

- [x] 3.1 Look at the tab and the queue row on scratch data, wide and at 320 px
- [x] 3.2 Run test, typecheck, lint and `openspec validate --all --strict`
