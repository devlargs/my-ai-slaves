import type { CommitFile } from "@my-ai-slaves/shared";
import { FILE_STATUS } from "@/components/git-graph/files.types";
import { cn } from "@/lib/utils";

export interface FileStatusIconProps {
  status: CommitFile["status"];
}

export function FileStatusIcon({ status }: FileStatusIconProps) {
  const { icon: Icon, className, word } = FILE_STATUS[status];
  return <Icon className={cn("size-3.5 shrink-0", className)} aria-label={word} />;
}
