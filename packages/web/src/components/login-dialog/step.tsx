import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import type { StepIconKind } from "@/components/login-dialog/login-dialog.types";

interface StepProps {
  icon: StepIconKind;
  text: string;
}

export function Step({ icon, text }: StepProps) {
  return (
    <div className="flex items-center gap-2 text-[13px]">
      {icon === "spin" && <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />}
      {icon === "ok" && <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />}
      {icon === "fail" && <XCircle className="size-4 shrink-0 text-danger-ink" />}
      <span>{text}</span>
    </div>
  );
}
