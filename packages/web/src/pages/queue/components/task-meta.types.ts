import {
  CircleDotIcon,
  CpuIcon,
  EyeIcon,
  FolderGit2Icon,
  FolderPlusIcon,
  GaugeIcon,
  GitBranchIcon,
  GitCommitHorizontalIcon,
  HashIcon,
  type LucideIcon,
  UserRoundCogIcon,
  UserRoundIcon,
} from "lucide-react";

/** The icon beside each fact's label in a task's facts table. */
export const FACT_ICONS: Record<string, LucideIcon> = {
  repo: FolderGit2Icon,
  also: FolderPlusIcon,
  account: UserRoundIcon,
  override: UserRoundCogIcon,
  model: CpuIcon,
  effort: GaugeIcon,
  mode: EyeIcon,
  "started on": GitCommitHorizontalIcon,
  "old branch": GitBranchIcon,
  from: CircleDotIcon,
  id: HashIcon,
};
