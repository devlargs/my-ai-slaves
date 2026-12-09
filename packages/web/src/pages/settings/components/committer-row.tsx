import type { Committer } from "@my-ai-slaves/shared";
import { PencilIcon, SaveIcon, StarIcon, TagIcon, Trash2Icon } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCommitterRow } from "../hooks/use-committer-row";
import { isValidEmail } from "../committers.utils";

interface CommitterRowProps {
  committer: Committer;
  isDefault: boolean;
  busy: boolean;
  onMakeDefault: () => void;
  onEdit: (edited: Committer) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
}

export function CommitterRow({ committer, isDefault, busy, onMakeDefault, onEdit, onDelete }: CommitterRowProps) {
  const { editing, startEditing, name, setName, email, setEmail, label, setLabel, valid, submit, cancel } = useCommitterRow(
    committer,
    onEdit,
  );

  if (editing) {
    return (
      <form className="flex flex-wrap items-center gap-2 rounded-lg border border-rule bg-surface px-2.5 py-2" onSubmit={submit}>
        <Input aria-label="Full name" value={name} onChange={(e) => setName(e.target.value)} className="min-w-40 flex-1" maxLength={200} />
        <Input
          aria-label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="min-w-40 flex-1 font-mono text-xs"
          maxLength={200}
          aria-invalid={!isValidEmail(email)}
        />
        <Input
          aria-label="Label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Label"
          className="w-32"
          maxLength={40}
        />
        <Button type="submit" size="sm" disabled={!valid || busy}>
          <SaveIcon /> Save
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={cancel}>
          Cancel
        </Button>
      </form>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2 rounded-lg border border-rule bg-surface px-2.5 py-2 transition-colors hover:border-rule-strong">
      <div className="min-w-0 flex-1 basis-40">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{committer.name}</span>
          {committer.label && (
            <Badge variant="default" className="gap-1">
              <TagIcon className="size-3 text-muted-foreground" />
              {committer.label}
            </Badge>
          )}
          {isDefault && <Badge variant="outline">default</Badge>}
        </div>
        <div className="truncate font-mono text-[11px] text-muted-foreground">{committer.email}</div>
      </div>
      {!isDefault && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={onMakeDefault}>
          <StarIcon /> Make default
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={startEditing}>
        <PencilIcon /> Edit
      </Button>
      <ConfirmButton
        size="icon-sm"
        variant="ghost"
        className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
        aria-label={`Delete ${committer.name}`}
        title={`Delete ${committer.name}?`}
        description={
          <p>
            Repos that commit as {committer.name} switch to the default committer
            {isDefault ? " (none after this, so your git config)" : ""}.
          </p>
        }
        confirmLabel="Delete committer"
        onConfirm={async () => {
          await onDelete();
        }}
      >
        <Trash2Icon />
      </ConfirmButton>
    </div>
  );
}
