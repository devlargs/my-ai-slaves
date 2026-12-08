## ADDED Requirements

### Requirement: Copy a reply
Right-clicking an agent reply in a task's output (in the task detail, History and a background task's view, full
screen or not) SHALL open a menu offering "Copy". Copy SHALL put on the clipboard the text the user has selected
inside that reply, or, when nothing inside it is selected, the whole reply as the agent wrote it (its markdown).
Right-clicking elsewhere in the output SHALL keep the normal behaviour.

#### Scenario: Copy a whole reply
- **WHEN** the user right-clicks a reply with nothing selected and chooses Copy
- **THEN** the reply's full text, as markdown, is on the clipboard

#### Scenario: Copy a selection
- **WHEN** the user selects part of a reply, right-clicks it and chooses Copy
- **THEN** only the selected text is on the clipboard

#### Scenario: Elsewhere in the output
- **WHEN** the user right-clicks a tool call or their own message
- **THEN** no reply menu opens
