import { LibraryBigIcon } from "lucide-react";

/** The library is empty: what a saved prompt could be. */
export function NoPrompts() {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-rule-strong p-5">
      <LibraryBigIcon className="size-5 text-muted-foreground" />
      <p className="text-[13px] text-muted-foreground">
        No saved prompts yet. Add your first one with Add prompt, for example &ldquo;Analyze a Jira ticket&rdquo; or &ldquo;Plan
        first and wait for my OK&rdquo;.
      </p>
    </div>
  );
}
