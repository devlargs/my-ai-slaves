import type { ProviderId } from "@my-ai-slaves/shared";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { THIS_MACHINE, thisMachine } from "@/lib/machine";
import type { AccountsCardState } from "../hooks/use-accounts-card";
import { THIS_MAC } from "../settings.types";

interface NewAccountFormProps {
  form: Pick<
    AccountsCardState,
    | "label"
    | "setLabel"
    | "labelValid"
    | "runsOn"
    | "pickRunsOn"
    | "hosts"
    | "provider"
    | "setProvider"
    | "hasCursor"
    | "hasGemini"
    | "remoteHost"
    | "busy"
    | "create"
  >;
}

/** Adds a subscription account: label, where it runs and which CLI. */
export function NewAccountForm({ form }: NewAccountFormProps) {
  const { label, setLabel, labelValid, runsOn, pickRunsOn, hosts, provider, setProvider, hasCursor, hasGemini, remoteHost, busy, create } =
    form;
  return (
    <form
      className="flex flex-wrap items-end gap-2 border-t pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <div className="flex min-w-48 flex-1 flex-col gap-1">
        <Label htmlFor="account-label">New account label</Label>
        <Input
          id="account-label"
          value={label}
          onChange={(e) => setLabel(e.target.value.toLowerCase())}
          placeholder="work_1-claude"
          className="font-mono text-xs"
          aria-invalid={label !== "" && !labelValid}
        />
      </div>
      <div className="flex min-w-36 flex-1 flex-col gap-1 sm:w-44 sm:flex-none">
        <Label>Runs on</Label>
        <Select
          aria-label="Runs on"
          value={runsOn}
          onValueChange={pickRunsOn}
          options={[
            { value: THIS_MAC, label: THIS_MACHINE },
            ...hosts.map((h) => ({ value: h, label: `${h} (SSH)` })),
          ]}
        />
      </div>
      <div className="flex min-w-36 flex-1 flex-col gap-1 sm:w-44 sm:flex-none">
        <Label>Provider</Label>
        <Select
          value={provider}
          onValueChange={(v) => setProvider(v as ProviderId)}
          options={[
            { value: "claude-code", label: "Claude Code" },
            { value: "cursor-agent", label: "Cursor Agent", disabled: hasCursor },
            { value: "antigravity", label: "Gemini (Antigravity)", disabled: hasGemini },
          ]}
        />
      </div>
      <Button type="submit" disabled={!labelValid || busy}>
        <PlusIcon /> {remoteHost ? "Add" : "Add & log in"}
      </Button>
      <p className="w-full text-[11px] text-muted-foreground">
        {remoteHost ? (
          <>
            Runs tasks on <code className="font-mono">{remoteHost}</code> over SSH with whatever Claude / Cursor / Gemini login is
            already on that server. Use it in the chains of repos on that host.
          </>
        ) : (
          <>
            Labels: lowercase letters, digits, <code>_</code> and <code>-</code>. Each Claude account gets its own
            config folder so logins don&apos;t collide. Only one Cursor and one Gemini account are supported on{" "}
            {thisMachine}: the Cursor and Antigravity (<code className="font-mono">agy</code>) CLIs each keep their login in
            one place, shared by every config folder.
          </>
        )}
      </p>
    </form>
  );
}
