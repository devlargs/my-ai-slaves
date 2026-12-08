import { useState } from "react";
import { Input } from "@/components/ui/input";

export interface BranchNameInputProps {
  onSubmit: (name: string) => void;
  onCancel: () => void;
  busy: boolean;
}

/** Inline "enter branch name" field on the checked-out commit's row. */
export function BranchNameInput({ onSubmit, onCancel, busy }: BranchNameInputProps) {
  const [name, setName] = useState("");
  return (
    <Input
      autoFocus
      value={name}
      disabled={busy}
      placeholder="enter branch name"
      onChange={(e) => setName(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && name.trim()) onSubmit(name.trim());
      }}
      onBlur={() => !name.trim() && !busy && onCancel()}
      className="h-6 rounded-md px-2 font-mono text-xs"
    />
  );
}
