import {
  BarChart3Icon,
  FolderGit2Icon,
  HistoryIcon,
  LibraryBigIcon,
  ListOrderedIcon,
  type LucideIcon,
  SettingsIcon,
  SquareTerminalIcon,
  UserRoundIcon,
} from "lucide-react";

export type Route = "queue" | "repos" | "prompts" | "settings" | "account" | "history" | "stats" | "scripts";

export interface NavItem {
  route: Route;
  label: string;
  icon: LucideIcon;
}

export const NAV: NavItem[] = [
  { route: "queue", label: "Queue", icon: ListOrderedIcon },
  { route: "repos", label: "Repos", icon: FolderGit2Icon },
  { route: "prompts", label: "Prompts", icon: LibraryBigIcon },
  { route: "settings", label: "Settings", icon: SettingsIcon },
  { route: "account", label: "Account", icon: UserRoundIcon },
  { route: "history", label: "History", icon: HistoryIcon },
  { route: "stats", label: "Statistics", icon: BarChart3Icon },
  { route: "scripts", label: "Running Scripts", icon: SquareTerminalIcon },
];

/** How many tasks the queue holds, how many run and how many wait for review. */
export interface QueueTally {
  total: number;
  running: number;
  review: number;
  answered: number;
}
