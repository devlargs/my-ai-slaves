## ADDED Requirements

### Requirement: Diff file list shows folders
The Diff view's file list SHALL show where each file lives: as a folder tree by default, where clicking a folder collapses or opens it and a folder holding only one folder is shown together with it as one row, or as full paths, switched with a Path / Tree toggle. Either way each file keeps its added/removed line counts.

#### Scenario: Files in folders
- **WHEN** a task changed `openspec/changes/x/specs/a/spec.md`, `openspec/changes/x/specs/b/spec.md` and `package.json`
- **THEN** the list shows a folder row `openspec/changes/x/specs` with folders `a` and `b` under it, each holding its `spec.md`, and `package.json` at the top level

#### Scenario: Full paths
- **WHEN** the user picks Path on the toggle
- **THEN** each file is listed with its full path, still with its added/removed counts
