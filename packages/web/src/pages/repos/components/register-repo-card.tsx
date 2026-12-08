import type { RepoView } from "@my-ai-slaves/shared";
import { FolderGit2Icon, FolderOpenIcon, LaptopIcon, Loader2Icon, PlusIcon, ServerIcon } from "lucide-react";
import { FolderBrowserDialog } from "@/components/folder-browser";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { THIS_MACHINE } from "@/lib/machine";
import { cn } from "@/lib/utils";
import { hostOptionLabel } from "../repos.utils";
import { useRegisterRepo } from "./use-register-repo";

interface RegisterRepoCardProps {
  onRegistered: (repo: RepoView) => void;
}

export function RegisterRepoCard({ onRegistered }: RegisterRepoCardProps) {
  const { where, setWhere, hosts, host, setHost, current, path, setPath, browsing, setBrowsing, busy, register } =
    useRegisterRepo(onRegistered);

  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <Label htmlFor="repo-path" className="whitespace-nowrap">Register a repository</Label>
          <div className="flex rounded-full border border-rule bg-paper-2 p-0.5" role="radiogroup" aria-label="Where the repo is">
            {(
              [
                ["local", THIS_MACHINE, LaptopIcon],
                ["remote", "Remote (SSH)", ServerIcon],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={where === value}
                onClick={() => setWhere(value)}
                className={cn(
                  "flex h-6 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-colors",
                  where === value ? "bg-surface text-ink shadow-[0_1px_2px_oklch(0%_0_0/0.08)]" : "text-muted-foreground hover:text-ink",
                )}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {where === "remote" && (
          <div className="flex flex-col gap-1.5">
            {hosts && hosts.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No SSH hosts found. Add one to <code className="font-mono">~/.ssh/config</code> (the same list VS Code&apos;s
                Remote Explorer shows), then come back.
              </p>
            ) : (
              <Select
                aria-label="SSH host"
                value={host}
                onValueChange={setHost}
                placeholder={hosts ? "Choose a host" : "Loading SSH hosts…"}
                disabled={!hosts}
                options={(hosts ?? []).map((h) => ({ value: h.host, label: hostOptionLabel(h) }))}
              />
            )}
            {current && current.recentFolders.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-muted-foreground">Opened in VS Code:</span>
                {current.recentFolders.map((f) => (
                  <button
                    key={f}
                    type="button"
                    disabled={busy}
                    onClick={() => void register(f)}
                    title={`Register ${current.host}:${f}`}
                    className="flex h-6 cursor-pointer items-center gap-1 rounded-full border border-rule bg-surface px-2.5 font-mono text-[11px] text-ink-2 transition-colors hover:border-rule-strong hover:text-ink disabled:opacity-50"
                  >
                    <FolderGit2Icon className="size-3 text-muted-foreground" />
                    {f.split("/").pop()}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <form
          className="flex flex-wrap justify-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void register(path);
          }}
        >
          <Input
            id="repo-path"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder={where === "remote" ? "/home/you/projects/my-repo" : "/Users/you/code/my-repo"}
            className="w-auto min-w-48 flex-1 font-mono text-xs"
          />
          <Button
            type="button"
            variant="outline"
            disabled={where === "remote" && !host}
            onClick={() => setBrowsing(true)}
          >
            <FolderOpenIcon /> Browse
          </Button>
          <Button type="submit" disabled={busy || !path.trim() || (where === "remote" && !host)}>
            {busy ? <Loader2Icon className="animate-spin" /> : <PlusIcon />} Register
          </Button>
        </form>
        {where === "remote" && (
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Tasks for a remote repo run on that server over SSH, with git and the Claude / Cursor / Gemini (agy) CLI installed and
            logged in there. Add a matching account under Settings → Accounts (&ldquo;Runs on&rdquo; the host).
          </p>
        )}
      </CardContent>
      <FolderBrowserDialog
        open={browsing}
        onOpenChange={setBrowsing}
        host={where === "remote" ? (host ?? null) : null}
        onPick={(p) => void register(p)}
      />
    </Card>
  );
}
