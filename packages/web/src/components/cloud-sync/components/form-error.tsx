import { TriangleAlertIcon } from "lucide-react";
import type { ReactElement } from "react";
import { cn } from "@/lib/utils";

export interface FormErrorProps {
  message: string;
  className?: string;
}

/** A request's error under a cloud sync form, with a warning icon. */
export function FormError({ message, className }: FormErrorProps): ReactElement {
  return (
    <p className={cn("flex items-start gap-1.5", className)} role="alert">
      <TriangleAlertIcon className="mt-px size-3.5 shrink-0" />
      {message}
    </p>
  );
}
