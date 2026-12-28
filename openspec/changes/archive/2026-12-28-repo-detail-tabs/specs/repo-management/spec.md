## ADDED Requirements

### Requirement: Tabs on an opened repo
An expanded repo card SHALL show one of four tabs at a time: Repo prompts, Scripts, GitHub issues and Settings (name, labels, base branch, account chain, committer and, for a local repo, its folder). Repo prompts SHALL be picked first. The Repo prompts and Scripts tabs SHALL show how many the repo has where there is room (from 640 px wide). Switching tabs SHALL keep unsaved edits. A field that is saved with a button SHALL show that button only while the field differs from what is saved.

#### Scenario: Open a repo
- **WHEN** the user opens repo `app`, which has 2 repo prompts
- **THEN** its card shows the Repo prompts tab, marked 2, with the prompts, and none of the other tabs' settings

#### Scenario: Unsaved edit survives a tab switch
- **WHEN** the user types a new name in Settings without saving, looks at Scripts and comes back to Settings
- **THEN** the typed name is still in the field with its Save button

#### Scenario: Nothing to save
- **WHEN** the user opens the Settings tab and changes nothing
- **THEN** no Save button shows next to the name or the base branch

## MODIFIED Requirements

### Requirement: Open a repo from the grid
Clicking a tile (or pressing Enter on it) SHALL replace the grid with that repo's full, expanded card and an "All repositories" button that goes back to the grid; the page's intro and the Register card SHALL be hidden meanwhile, keeping what was typed in the card. A link to `#/repos?repo=<id>` in grid view SHALL open that repo the same way. Removing the opened repo SHALL go back to the grid. Unsaved edits in a repo opened earlier in the visit SHALL be kept when going back and opening it again.

#### Scenario: Open and go back
- **WHEN** the user clicks the `app` tile, then "All repositories"
- **THEN** the page shows `app`'s card with all its settings in tabs and no Register card, then the grid with the Register card again

#### Scenario: Deep link in grid view
- **WHEN** the user opens `#/repos?repo=app` in grid view
- **THEN** the page shows `app`'s expanded card

#### Scenario: Remove from the opened repo
- **WHEN** the user removes the opened repo
- **THEN** the page goes back to the grid without that repo
