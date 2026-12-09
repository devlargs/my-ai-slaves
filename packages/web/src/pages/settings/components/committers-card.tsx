import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useCommittersCard } from "../hooks/use-committers-card";
import { isValidEmail } from "../committers.utils";
import { CommitterRow } from "./committer-row";

export function CommittersCard() {
  const { data, name, setName, email, setEmail, label, setLabel, valid, busy, add, makeDefault, edit, remove } =
    useCommittersCard();

  if (!data) {
    return (
      <Card>
        <CardContent className="text-[13px] text-muted-foreground">Loading committers…</CardContent>
      </Card>
    );
  }
  const { committers, defaultCommitterId } = data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Committers</CardTitle>
        <span className="text-xs text-muted-foreground">Each repo picks one; repos that don&apos;t use the default</span>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {committers.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            None yet, so tasks commit with your git config. Add one below.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {committers.map((c) => (
              <CommitterRow
                key={c.id}
                committer={c}
                isDefault={c.id === defaultCommitterId}
                busy={busy}
                onMakeDefault={() => makeDefault(c.id)}
                onEdit={edit}
                onDelete={() => remove(c.id)}
              />
            ))}
          </div>
        )}

        <form
          className="flex flex-wrap items-end gap-2 border-t pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <Label htmlFor="committer-name">Full name</Label>
            <Input id="committer-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" autoComplete="name" maxLength={200} />
          </div>
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <Label htmlFor="committer-email">Email</Label>
            <Input
              id="committer-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@example.com"
              autoComplete="email"
              className="font-mono text-xs"
              maxLength={200}
              aria-invalid={email.trim() !== "" && !isValidEmail(email)}
            />
          </div>
          <div className="flex w-36 flex-col gap-1">
            <Label htmlFor="committer-label">Label</Label>
            <Input
              id="committer-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Work"
              maxLength={40}
            />
          </div>
          <Button type="submit" disabled={!valid || busy}>
            <PlusIcon /> Add
          </Button>
          <p className="w-full text-[11px] text-muted-foreground">
            Author and committer of every commit on a repo&apos;s tasks. With no default, repos that don&apos;t pick one use
            your git config. The label is optional and only tells identities apart here; git never sees it.
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
