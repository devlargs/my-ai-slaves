import type { RepoView, TaskMode } from "@my-ai-slaves/shared";
import { RepoPicker } from "@/components/repo-picker";
import { Select } from "@/components/ui/select";
import { DEFAULT_PICK } from "../drafts";
import { MODE_OPTIONS, MODE_TITLE, NO_REPO_MODE_TITLE } from "../modes";
import { accountOptions, effortOptions, listedAccounts, modelOptions, modelTitle } from "./composer.utils";
import type { ComposerPicks } from "./use-composer-picks";

type ComposerPickersProps = { picks: ComposerPicks; repos: RepoView[] | undefined };

/** The row above the message: repos, account, model and effort, mode. */
export function ComposerPickers({ picks, repos }: ComposerPickersProps) {
  const { bare, cursorOnly } = picks;
  return (
    <div className="flex flex-wrap gap-1.5 border-b border-rule px-2 py-1.5">
      <RepoPicker repos={repos ?? []} value={{ main: picks.repo, extras: picks.extras }} onChange={picks.selectRepos} />
      <Select
        aria-label="Account"
        value={picks.needsAccount ? "" : picks.account}
        placeholder="Pick a subscription"
        onValueChange={picks.setAccount}
        className="h-7 min-w-0 border-transparent bg-transparent text-xs hover:bg-paper-2"
        options={accountOptions(listedAccounts(picks.accounts, repos, picks.account), bare)}
      />
      {/* One group, so model and effort stay together when the row wraps. */}
      <span className="flex max-w-full min-w-0 gap-1.5" title={modelTitle(cursorOnly, picks.pickedProvider)}>
        <Select
          aria-label="Model"
          value={cursorOnly ? DEFAULT_PICK : picks.model}
          onValueChange={picks.pickModel}
          disabled={cursorOnly}
          className="h-7 min-w-0 border-transparent bg-transparent text-xs whitespace-nowrap hover:bg-paper-2"
          options={modelOptions(picks.model)}
        />
        <Select
          aria-label="Effort"
          value={cursorOnly ? DEFAULT_PICK : picks.effort}
          onValueChange={picks.pickEffort}
          disabled={cursorOnly}
          className="h-7 min-w-0 border-transparent bg-transparent text-xs whitespace-nowrap hover:bg-paper-2"
          options={effortOptions()}
        />
      </span>
      <span
        className="flex max-w-full min-w-0"
        title={bare ? NO_REPO_MODE_TITLE : MODE_TITLE}
      >
        <Select
          aria-label="Mode"
          value={bare ? "ask" : picks.mode}
          disabled={bare}
          onValueChange={(v) => picks.setMode(v as TaskMode)}
          className="h-7 min-w-0 border-transparent bg-transparent text-xs whitespace-nowrap hover:bg-paper-2"
          options={MODE_OPTIONS}
        />
      </span>
    </div>
  );
}
