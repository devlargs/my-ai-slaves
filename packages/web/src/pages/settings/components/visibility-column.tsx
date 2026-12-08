import type { ReactNode } from "react";
import { Label } from "@/components/ui/input";

interface VisibilityColumnProps {
  title: string;
  empty: string;
  children: ReactNode[];
}

export function VisibilityColumn({ title, empty, children }: VisibilityColumnProps) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label>{title}</Label>
      {children.length === 0 ? (
        <p className="text-xs text-muted-foreground">{empty}</p>
      ) : (
        <div className="flex flex-col divide-y divide-rule rounded-md border border-rule">{children}</div>
      )}
    </div>
  );
}
