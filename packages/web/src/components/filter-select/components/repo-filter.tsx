import type { ReactElement } from "react";
import { FilterSelect } from "@/components/filter-select/components/filter-select";
import type { RepoCount } from "@/components/filter-select/filter-select.types";
import { repoOptions } from "@/components/filter-select/filter-select.utils";
import { useRepoName } from "@/lib/hooks";

export interface RepoFilterProps {
  /** The repos in the list, with their number of tasks. */
  repos: readonly RepoCount[];
  /** The ticked repo ids; none = every repo. */
  value: readonly string[];
  onChange: (repos: string[]) => void;
  /** How many tasks the list has in all; a cross-repo task counts for each of its repos, so this can be less than their sum. */
  total: number;
}

/** The Repo dropdown of the Queue and History lists. */
export function RepoFilter({ repos, value, onChange, total }: RepoFilterProps): ReactElement {
  const repoName = useRepoName();
  return <FilterSelect label="Repo" options={repoOptions(repos, value, repoName)} total={total} value={value} onChange={onChange} />;
}
