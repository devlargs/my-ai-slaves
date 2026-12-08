## ADDED Requirements

### Requirement: Commit body as markdown
The details panel SHALL render a commit's body as markdown the same way the task view renders replies (tables, lists,
links, code; no raw HTML, no remote images; text too complex to parse is shown plain).

#### Scenario: Markdown body
- **WHEN** a commit's body holds a markdown table of package updates with links
- **THEN** the panel shows a table with clickable links, not the raw pipes and brackets
