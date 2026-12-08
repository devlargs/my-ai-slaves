import type { CommitFile } from "@my-ai-slaves/shared";
import { FileMinusIcon, FilePenIcon, FilePlusIcon, FileSymlinkIcon } from "lucide-react";

export const FILE_STATUS: Record<CommitFile["status"], { word: string; icon: typeof FilePenIcon; className: string }> = {
  A: { word: "added", icon: FilePlusIcon, className: "text-success-ink" },
  M: { word: "modified", icon: FilePenIcon, className: "text-warning-ink" },
  D: { word: "deleted", icon: FileMinusIcon, className: "text-danger-ink" },
  R: { word: "renamed", icon: FileSymlinkIcon, className: "text-signal-ink" },
  C: { word: "copied", icon: FileSymlinkIcon, className: "text-signal-ink" },
  T: { word: "type changed", icon: FilePenIcon, className: "text-warning-ink" },
};

/** A button on a file row, shown on hover (e.g. "Stage File"). */
export interface FileAction {
  label: string;
  onClick: (file: CommitFile) => void;
  disabled?: boolean;
}

export type FileView = "path" | "tree";

export const FILE_VIEWS = ["path", "tree"] as const satisfies readonly FileView[];
