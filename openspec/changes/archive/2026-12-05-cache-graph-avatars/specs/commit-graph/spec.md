# Spec Delta

## ADDED Requirements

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
