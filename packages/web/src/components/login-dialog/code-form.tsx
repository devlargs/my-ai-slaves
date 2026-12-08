import { Loader2 } from "lucide-react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface CodeFormProps {
  code: string;
  onCodeChange: (code: string) => void;
  submitting: boolean;
  onSubmit: (e: FormEvent) => void;
}

/** Paste the code the sign-in page showed instead of redirecting. */
export function CodeForm({ code, onCodeChange, submitting, onSubmit }: CodeFormProps) {
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-1.5 pt-1">
      <p className="text-xs text-muted-foreground">Paste the code the sign-in page showed you:</p>
      <div className="flex gap-2">
        <Input
          autoFocus
          value={code}
          onChange={(e) => onCodeChange(e.target.value)}
          placeholder="Paste code here"
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
        />
        <Button type="submit" size="sm" disabled={!code.trim() || submitting}>
          {submitting ? <Loader2 className="size-4 animate-spin" /> : null} Submit
        </Button>
      </div>
    </form>
  );
}
