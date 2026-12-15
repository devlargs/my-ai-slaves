## ADDED Requirements

### Requirement: Unknown host name is explained
The system SHALL, when a remote repo's reachability check fails because ssh cannot resolve the host name, the saved host has no mapping on this computer and it is not a host in this computer's `~/.ssh/config`, give the reason "<host> isn't a host in this <Mac/PC>'s ~/.ssh/config: pick its name under Settings → SSH hosts." instead of ssh's own error; every other failure keeps ssh's reason.

#### Scenario: Repo added on the Mac, opened on the PC
- **GIVEN** a repo with host `dev`, which the PC's `~/.ssh/config` lacks, and no mapping for `dev` on the PC
- **WHEN** the PC checks whether the repo can be reached and ssh can't resolve `dev`
- **THEN** the repo is unreachable with the reason "dev isn't a host in this PC's ~/.ssh/config: pick its name under Settings → SSH hosts."
- **AND** its waiting tasks' note carries that reason

#### Scenario: Host in the config that doesn't resolve
- **GIVEN** a repo whose host is in this computer's `~/.ssh/config`
- **WHEN** ssh can't resolve it
- **THEN** the reason is ssh's own error
