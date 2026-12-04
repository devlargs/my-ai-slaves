# Cloud sync (Firebase)

The Account page's **Cloud sync** card keeps your settings the same on every computer you use My AI Slaves on (a Mac
and a Windows PC, say). It goes through **your own Firebase project** on the free **Spark** plan: only
Firebase Authentication (email + password) and Cloud Firestore are used. No Cloud Functions, no Storage,
nothing that needs billing.

## What syncs

- Subscription accounts: their name, CLI, SSH host, command and hidden flag, and their place in each repo's
  chain. **Never their logins**: the `cli-config/` folders, the macOS Keychain and every token stay on each
  computer. An account that arrives from another computer shows **Log in** until you log in on this one.
- Committers, General settings (base prompt, parallel tasks, cooldown, avatars, issue polling, each CLI's
  model and permission mode). Each computer keeps its own CLI command (`claude` or a full Windows path).
- Security (hidden repos and subscriptions stay hidden everywhere).
- The Prompts library and each repo's prompts. Screenshots on prompts are **not** uploaded (files would
  need Firebase Storage); a prompt shows "Screenshot not on this computer" where the file is missing.
- Repos (name, labels, base branch, account chain, committer, hidden, GitHub issue import settings) and
  label colours. Each computer keeps **its own path** for a repo; SSH repos share one path.

Never synced: the Desktop app section, the queue, history, activity logs, attachments, `cli-config/`,
Data recoveries, `github-issues.json` (so no issue is queued twice) and anything with a token.

## Set up Firebase (once)

1. Go to the [Firebase console](https://console.firebase.google.com/), **Add project** (Google Analytics
   isn't needed). The project stays on the free Spark plan.
2. **Build → Authentication → Get started → Sign-in method**: enable **Email/Password**.
3. **Build → Firestore Database → Create database**: pick a location, start in **production mode**.
4. Deploy the rules from this repo's [`firestore.rules`](../firestore.rules), which allow each signed-in
   user to read and write only `users/{their uid}/**`:
   - in the console: **Firestore → Rules**, paste the file's content, **Publish**; or
   - with the Firebase CLI: `npm i -g firebase-tools`, `firebase login`, then from the repo
     `firebase deploy --only firestore:rules --project <your-project-id>`.
5. **Project settings → General → Your apps → Add app → Web** (no hosting needed). Copy `apiKey`,
   `authDomain`, `projectId` and `appId` from the config it shows.

## Sign in

On each computer: Account → Cloud sync, paste the four config values (**Save config**), then **Create
account** the first time and **Sign in** on the others. Instead of typing the config you can set
`SLAVES_FIREBASE_API_KEY`, `SLAVES_FIREBASE_AUTH_DOMAIN`, `SLAVES_FIREBASE_PROJECT_ID` and
`SLAVES_FIREBASE_APP_ID` before starting the app.

- If the cloud is empty, this computer's settings are uploaded.
- If both the cloud and this computer have settings, you're asked once: **Use cloud settings**, **Upload
  this Mac's/PC's settings**, or **Merge (newest wins per item)**. Your files are copied first
  (`<file>.before-sync-<time>`, listed under Settings → Data file backups).

After that, a change you save is uploaded a moment later and the other computers pick it up while they're
open. Each document keeps its newest version (last write wins); repo paths and CLI commands are kept per
computer. Signed out, the app works fully offline, exactly as before.

A repo that arrives without a folder on this computer is marked **path not set**: its tasks wait and it
can't be picked for new tasks until you click **Set the path on this Mac/PC** on the Repos page. Signed
out, it shows as unreachable instead (sign in again to set its path).

Sync is optional: until you sign in, nothing of it runs (the Firebase SDK isn't even loaded) and no file is
added to `.data`, except `cloud.json` once you save a Firebase config. Signing out deletes `.data/cloud-session.json` and leaves everything else as it is. If
Firebase can't be reached or the config is wrong, the app keeps working locally, the error shows in the
Cloud sync card, and it retries now and then while you're signed in and the window is active.

## One active machine at a time

While you're signed in on several computers, only one is **active**. The one you sign in on becomes active;
the others lock and show "My AI Slaves is active on your PC" with **Take over here** (and Sign out).
Clicking it makes this computer the active one and locks the other the same way, within a second or two
(the existing Firestore listener sees it; nothing polls). The lease is one document,
`users/{uid}/presence/active` (`machineId`, `machineName`, `platform`, `since`, `runningTasks`, `updatedAt`,
the times from Firestore's server clock), claimed in a transaction so two computers clicking at once can't
both win. Each computer's `machines/{machineId}` also carries its `runningTasks`, written only when the
number changes.

On a locked computer the server refuses changes (HTTP 423), starts nothing new (queued tasks, replies,
fallbacks) and doesn't poll GitHub issues; tasks already running finish, and you can watch them read-only.
It keeps pulling settings, so it's up to date when you take over. Logins are never touched.

If the active computer is switched off, the lock stays until you click Take over here. Offline, the last
known state holds: an active computer stays usable, a locked one stays locked, and a Take over here
clicked meanwhile is sent once Firebase is back. Signed out, nothing ever locks; signing out of a locked
computer unlocks it at once (local-only again) and leaves the lease to whoever has it.

## Privacy

The page in your browser never talks to Firebase: the app's local server does all of it. Your password
goes from the page to that local server once, which passes it to Firebase Auth; it is never stored or
logged. Only Firebase's login token is kept, in `.data/cloud-session.json`. The Firebase config is kept in
`.data/cloud.json` (or the env vars) and is never committed.
