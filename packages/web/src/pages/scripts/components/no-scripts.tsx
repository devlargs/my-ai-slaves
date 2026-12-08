import { TerminalIcon } from "lucide-react";

/** Nothing is running: where to start a script. */
export function NoScripts() {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-rule px-6 py-12 text-center">
      <TerminalIcon className="size-5 text-muted-foreground" />
      <p className="text-[13px] text-ink-2">No scripts are running.</p>
      <p className="max-w-sm text-[12px] text-muted-foreground">
        Start one from a repo&apos;s Scripts on the{" "}
        <a href="#/repos" className="text-signal-ink underline underline-offset-2 hover:no-underline">
          Repos
        </a>{" "}
        page.
      </p>
    </div>
  );
}
