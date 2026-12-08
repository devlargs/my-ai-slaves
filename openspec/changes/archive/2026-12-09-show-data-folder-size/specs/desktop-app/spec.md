## ADDED Requirements

### Requirement: Data folder size on Settings
The Desktop app card on Settings SHALL show, under the data folder path, the total size and file count of everything in
the data folder, and its biggest top-level files and folders (up to five) with their sizes. It SHALL be measured when the
card opens and when the user clicks Refresh, never in the background.

#### Scenario: Folder size shown
- **WHEN** Settings opens in the desktop app and the data folder holds 1.2 GB in 4,812 files, most of it in `cli-config`
- **THEN** the card shows "Uses 1.2 GB · 4,812 files" and lists `cli-config` first with its size

#### Scenario: Refresh
- **WHEN** a task adds attachments and the user clicks Refresh on the card
- **THEN** the size is measured again and shows the new total

### Requirement: Data folder size measured without reading files
The data folder's size SHALL be measured from file sizes only: no file in it is opened or read (CLI logins included), and
links inside it are not followed.

#### Scenario: Link to a big folder
- **WHEN** the data folder holds a link to a 10 GB folder elsewhere
- **THEN** the size doesn't include that folder

### Requirement: Data folder in a cloud drive
When the data folder is inside a cloud drive folder (Google Drive, iCloud Drive, OneDrive, Dropbox or Box) on macOS or
Windows, the Desktop app card SHALL name that drive and say the whole folder is synced to it.

#### Scenario: Folder in Google Drive
- **WHEN** the data folder is inside the user's Google Drive folder
- **THEN** the card says the folder is in Google Drive and everything in it is synced there
