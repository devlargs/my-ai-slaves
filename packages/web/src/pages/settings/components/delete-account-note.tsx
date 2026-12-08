import type { AccountView } from "@my-ai-slaves/shared";
import { MACHINE } from "@/lib/machine";

interface DeleteAccountNoteProps {
  account: AccountView;
}

/** What deleting an account does, shown in its confirm dialog. */
export function DeleteAccountNote({ account }: DeleteAccountNoteProps) {
  return (
    <div className="flex flex-col gap-2">
      {account.host ? (
        <p>
          This removes it from the app and from every repo&apos;s chain. The login on{" "}
          <code className="font-mono text-xs">{account.host}</code> is left as it is.
        </p>
      ) : account.provider === "antigravity" ? (
        <p>
          This deletes its config folder <code className="font-mono text-xs">{account.configDir}</code> and removes it
          from every repo&apos;s chain. The Antigravity CLI has no logout command, so{" "}
          <code className="font-mono text-xs">agy</code> stays signed in on this {MACHINE}: to sign out, run{" "}
          <code className="font-mono text-xs">agy</code> and type <code className="font-mono text-xs">/logout</code>.
          It can&apos;t be deleted while a task is running on it.
        </p>
      ) : (
        <p>
          This logs the CLI out for this account, deletes its config folder{" "}
          <code className="font-mono text-xs">{account.configDir}</code>, and removes it from every repo&apos;s
          chain. Its session transcripts go with the folder, so tasks it ran can no longer take replies.
          It can&apos;t be deleted while a task is running on it.
        </p>
      )}
      {!account.host && account.provider === "cursor-agent" && (
        <p className="font-medium text-danger-ink">
          Cursor keeps one login per {MACHINE}, so this also logs out the Cursor CLI (<code>agent</code>) everywhere on
          this machine.
        </p>
      )}
    </div>
  );
}
