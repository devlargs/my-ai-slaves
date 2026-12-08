import {
  type Committer,
  DEFAULT_ISSUE_TEMPLATE,
  type GithubIssueMode,
  PROVIDER_SHORT_NAMES,
  type ProviderId,
  type RemoteHost,
  type Repo,
  type RepoView,
  type Settings,
  type UpdateRepoRequest,
} from "@my-ai-slaves/shared";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  ChevronRightIcon,
  CircleHelpIcon,
  EyeOffIcon,
  FolderGit2Icon,
  FolderOpenIcon,
  GitGraphIcon,
  LaptopIcon,
  LayoutGridIcon,
  ListIcon,
  Loader2Icon,
  PlayIcon,
  PlusIcon,
  RefreshCwIcon,
  ServerIcon,
  TagIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ConfirmButton } from "@/components/confirm-dialog";
import { FolderBrowserDialog } from "@/components/folder-browser";
import { GitGraphDialog } from "@/components/git-graph";
import { RepoScriptsPanel } from "@/components/repo-scripts";
import { LabelBadge, LabelColorPicker, LabelColorsButton, labelColorAttr } from "@/components/label-badge";
import { PageHeader } from "@/components/page-header";
import { pageColumn } from "@/lib/page-column";
import { RepoPromptsEditor } from "@/components/repo-prompts";
import { SortableList } from "@/components/sortable-list";
import { AccountStatusBadge, ProviderLabel } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tooltip } from "@/components/ui/tooltip";
import { api, attempt } from "@/lib/api";
import { clearApiCache, refreshRepoNames, setRepoNames, useApi, useLabelColor } from "@/lib/hooks";
import { MACHINE, PLATFORM_HERE, THIS_MACHINE, thisMachine } from "@/lib/machine";
import { parseReposView, REPOS_VIEW_KEY, type ReposView } from "@/lib/repos-view";
import { useStore } from "@/lib/store";
import { cn, storageGet, storageRemove, storageSet } from "@/lib/utils";

// Expanded repos used to be remembered; drop the stale key.
storageRemove("slaves.expandedRepos");

export function ReposPage() {
  const { data: repos, setData, reload } = useApi<RepoView[]>(() => api.getRepos(), [], "repos");
  // Grid of folder tiles (the default) or the list of cards; remembered across visits.
  const [view, setView] = useState<ReposView>(() => parseReposView(storageGet(REPOS_VIEW_KEY)));
  const pickView = (next: ReposView) => {
    setView(next);
    storageSet(REPOS_VIEW_KEY, next);
  };
  // Grid view: the repo opened from its tile (shown on its own), and the ones opened earlier in this
  // visit, kept mounted but hidden so an unsaved repo prompt survives going back to the grid.
  const [openId, setOpenId] = useState<string | null>(null);
  const [visited, setVisited] = useState<string[]>([]);
  // Every repo starts collapsed each time the page opens, except the ones with a script running.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  // Repos with a script running: marked on their tile; refreshed with the reachability below.
  const [running, setRunning] = useState<Set<string>>(() => new Set());
  const loadRunning = () =>
    api
      .getRunningScriptRepos()
      .then(({ repoIds }) => {
        setRunning(new Set(repoIds));
        return repoIds;
      })
      .catch(() => [] as string[]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page opens
  useEffect(() => {
    void loadRunning().then((repoIds) => {
      if (repoIds.length > 0) updateExpanded((set) => {
        for (const id of repoIds) set.add(id);
      });
    });
  }, []);

  const sorted = useMemo(
    () => [...(repos ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true })),
    [repos],
  );

  const updateExpanded = (change: (set: Set<string>) => void) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      change(next);
      return next;
    });
  const toggle = (id: string) => updateExpanded((set) => (set.has(id) ? set.delete(id) : set.add(id)));
  const scrollTo = (id: string) =>
    requestAnimationFrame(() => document.getElementById(`repo-${id}`)?.scrollIntoView({ block: "start", behavior: "smooth" }));
  /** Grid view: show one repo's full card instead of the grid. */
  const openRepo = (id: string) => {
    setOpenId(id);
    setVisited((list) => (list.includes(id) ? list : [...list, id]));
    scrollTo(id);
  };
  const backToGrid = () => {
    setOpenId(null);
    // Drop "?repo=" so following the same link again opens the repo again.
    if (location.hash.includes("?")) history.replaceState(null, "", location.hash.split("?")[0]);
  };
  /** Open a repo the way the current view does: on its own in the grid, expanded and scrolled to in the list. */
  const reveal = (id: string, inView: ReposView) => {
    if (inView === "grid") openRepo(id);
    else {
      updateExpanded((set) => set.add(id));
      scrollTo(id);
    }
  };

  // "#/repos?repo=<id>" (e.g. from the "repos need their path" alert): open that repo and scroll to it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: listens for the whole visit
  useEffect(() => {
    const go = () => {
      const id = new URLSearchParams(location.hash.split("?")[1] ?? "").get("repo");
      if (id) reveal(id, parseReposView(storageGet(REPOS_VIEW_KEY)));
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);

  // Reachability is re-checked on the server every minute; refresh what we show as well.
  // biome-ignore lint/correctness/useExhaustiveDependencies: interval
  useEffect(() => {
    const t = setInterval(() => {
      if (document.hidden) return; // nothing to refresh while the window isn't shown
      void api.getRepos().then(setData).catch(() => {});
      void loadRunning();
    }, 30_000);
    return () => clearInterval(t);
  }, []);

  // Tasks and History show these names too.
  useEffect(() => {
    if (repos) setRepoNames(repos);
  }, [repos]);

  // Filter by label (e.g. personal vs company); remembered across visits.
  const [filter, setFilter] = useState<string | null>(() => storageGet(FILTER_KEY));
  const pickFilter = (next: string | null) => {
    setFilter(next);
    storageSet(FILTER_KEY, next ?? "");
  };
  const allLabels = useMemo(() => collectLabels(repos ?? []), [repos]);
  const colorOf = useLabelColor();
  const activeFilter =
    filter === NO_LABEL
      ? NO_LABEL
      : (allLabels.find((l) => l.label.toLowerCase() === filter?.toLowerCase())?.label ?? null);
  const unlabelled = sorted.filter((r) => r.labels.length === 0).length;
  const shown = sorted.filter((r) =>
    activeFilter === null
      ? true
      : activeFilter === NO_LABEL
        ? r.labels.length === 0
        : r.labels.some((l) => l.toLowerCase() === activeFilter.toLowerCase()),
  );

  const replace = (repo: Repo) => setData((list) => list?.map((r) => (r.id === repo.id ? { ...r, ...repo } : r)));
  const removed = (id: string) => {
    updateExpanded((set) => set.delete(id));
    setVisited((list) => list.filter((v) => v !== id));
    if (openId === id) backToGrid();
    void reload();
  };
  const labelNames = allLabels.map((l) => l.label);
  // The opened repo, if it is still there (removed or hidden repos fall back to the grid).
  const opened = view === "grid" && openId ? (sorted.find((r) => r.id === openId) ?? null) : null;

  return (
    <div className={pageColumn}>
      <PageHeader
        title="Repositories"
        description={
          <>
            Tasks run in each repo exactly as it&apos;s checked out. The app never creates, switches or commits
            branches: the repo&apos;s prompts tell the agent how to handle changes.
          </>
        }
      />

      <RegisterRepoCard
        onRegistered={(repo) => {
          reveal(repo.id, view); // open the one you just added
          void reload();
        }}
      />

      {repos?.length === 0 && <p className="text-[13px] text-muted-foreground">No repositories yet.</p>}
      {opened ? (
        <div>
          <Button size="sm" variant="ghost" className="-ml-2" onClick={backToGrid}>
            <ArrowLeftIcon /> All repositories
          </Button>
        </div>
      ) : (
        sorted.length > 0 && (
          <div className="-mb-2 flex flex-wrap items-center gap-x-1 gap-y-2">
            {allLabels.length > 0 && (
              <div className="mr-auto flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Filter by label">
                <FilterChip active={activeFilter === null} onClick={() => pickFilter(null)} count={sorted.length}>
                  All
                </FilterChip>
                {allLabels.map(({ label, count }) => (
                  <FilterChip key={label} active={activeFilter === label} onClick={() => pickFilter(label)} count={count}>
                    <TagIcon className={cn("size-3", activeFilter !== label && "label-dot")} {...labelColorAttr(colorOf(label))} />
                    {label}
                  </FilterChip>
                ))}
                {unlabelled > 0 && (
                  <FilterChip active={activeFilter === NO_LABEL} onClick={() => pickFilter(NO_LABEL)} count={unlabelled}>
                    No label
                  </FilterChip>
                )}
                <LabelColorsButton labels={labelNames} />
              </div>
            )}
            <span className="ml-auto flex items-center gap-1">
              {view === "list" && shown.length > 1 && (
                <>
                  <Button size="sm" variant="ghost" onClick={() => updateExpanded((set) => {
                        for (const r of shown) set.add(r.id);
                      })}>
                    Expand all
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => updateExpanded((set) => set.clear())}>
                    Collapse all
                  </Button>
                </>
              )}
              <ViewSwitch view={view} onPick={pickView} />
            </span>
          </div>
        )
      )}
      {view === "list" &&
        shown.map((repo) => (
          <RepoCard
            key={repo.id}
            repo={repo}
            allLabels={labelNames}
            expanded={expanded.has(repo.id)}
            onToggle={() => toggle(repo.id)}
            onChange={replace}
            onDeleted={() => removed(repo.id)}
          />
        ))}
      {view === "grid" && (
        <>
          {!opened && shown.length > 0 && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 3xl:grid-cols-6" aria-label="Repositories">
              {shown.map((repo) => (
                <li key={repo.id} className="min-w-0">
                  <RepoTile repo={repo} running={running.has(repo.id)} onOpen={() => openRepo(repo.id)} />
                </li>
              ))}
            </ul>
          )}
          {visited.map((id) => {
            const repo = sorted.find((r) => r.id === id);
            if (!repo) return null;
            const isOpen = opened?.id === id;
            return (
              <div key={id} hidden={!isOpen}>
                <RepoCard
                  repo={repo}
                  allLabels={labelNames}
                  expanded={isOpen}
                  onChange={replace}
                  onDeleted={() => removed(id)}
                />
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

const VIEWS: { value: ReposView; label: string; icon: typeof ListIcon }[] = [
  { value: "grid", label: "Grid", icon: LayoutGridIcon },
  { value: "list", label: "List", icon: ListIcon },
];

/** Grid / List switch for the Repos page. */
function ViewSwitch({ view, onPick }: { view: ReposView; onPick: (view: ReposView) => void }) {
  return (
    <div role="radiogroup" aria-label="View" className="flex shrink-0 rounded-full border border-rule bg-surface p-0.5">
      {VIEWS.map(({ value, label, icon: Icon }) => {
        const active = view === value;
        return (
          <Tooltip key={value} content={`${label} view`}>
            <button
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`${label} view`}
              onClick={() => onPick(value)}
              className={cn(
                "inline-flex size-6 cursor-pointer items-center justify-center rounded-full transition-colors duration-150",
                "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--color-focus)",
                active ? "bg-paper-3 text-ink" : "text-muted-foreground hover:text-ink",
              )}
            >
              <Icon className="size-3.5" />
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** A repo as a folder tile in grid view; clicking it (or Enter) opens the repo's full card. */
function RepoTile({ repo, running, onOpen }: { repo: RepoView; running: boolean; onOpen: () => void }) {
  const colorOf = useLabelColor();
  const [graphOpen, setGraphOpen] = useState(false);
  const unreachable = repo.availability.state === "unreachable";
  const pathMissing = !repo.host && (repo.needsPath || repo.availability.state === "path-missing");
  const locked = unreachable || pathMissing;
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open ${repo.name}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className={cn(
        "group relative flex h-full min-w-0 cursor-pointer flex-col gap-2 rounded-lg border border-rule bg-surface p-3 text-left transition-colors",
        "hover:border-rule-strong hover:bg-paper-2/40 focus-visible:outline-2 focus-visible:outline-(--color-focus)",
        locked && "bg-paper-2/60",
      )}
    >
      <div className="flex min-w-0 items-center justify-between gap-1">
        <span
          className={cn("truncate text-sm font-medium text-ink transition-colors group-hover:text-signal-ink", locked && "opacity-55")}
          title={`${repo.name}\n${repo.path}`}
        >
          {repo.name}
        </span>
        <span className="flex shrink-0 items-center gap-0.5">
          {unreachable && (
            <Tooltip
              content={
                <>
                  <span className="font-medium">Unable to load the repo at this time.</span>
                  {repo.availability.message && <span className="mt-0.5 block text-paper/75">{repo.availability.message}</span>}
                  <span className="mt-0.5 block text-paper/75">Tasks for it wait and start once it&apos;s back.</span>
                </>
              }
            >
              <span role="img" aria-label="Unable to load the repo at this time" className="flex size-6 items-center justify-center text-warning-ink">
                <AlertTriangleIcon className="size-4" />
              </span>
            </Tooltip>
          )}
          {!locked && (
            <Tooltip content="Commit graph (all branches)">
              <button
                type="button"
                aria-label={`Open the commit graph of ${repo.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setGraphOpen(true);
                }}
                className="flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-paper-2 hover:text-signal-ink focus-visible:outline-2 focus-visible:outline-(--color-focus)"
              >
                <GitGraphIcon className="size-3.5" />
              </button>
            </Tooltip>
          )}
        </span>
      </div>
      <div className={cn("flex min-w-0 flex-col gap-1.5", locked && "opacity-55")}>
        <span className="flex min-w-0 flex-wrap items-center gap-1">
          {repo.labels.map((label) => (
            <LabelBadge key={label} label={label} color={colorOf(label)} className="max-w-full" />
          ))}
          {repo.host && (
            <Badge variant="outline" className="max-w-full gap-1 font-mono" title={`On ${repo.host} (SSH)`}>
              <ServerIcon className="size-3 shrink-0" />
              <span className="truncate">{repo.host}</span>
            </Badge>
          )}
          <Badge variant="outline" className="max-w-full font-mono" title="Base branch">
            <span className="truncate">{repo.defaultBranch}</span>
          </Badge>
        </span>
      </div>
      {(pathMissing || running) && (
        <span className="mt-auto flex flex-wrap gap-1">
          {pathMissing && <Badge variant="warning">path not set</Badge>}
          {running && (
            <Badge variant="success" className="gap-1" title="A script of this repo is running">
              <PlayIcon className="size-3" /> running
            </Badge>
          )}
        </span>
      )}
      {/* Its own events stay out of the tile (a click in the graph must not open the repo). */}
      <div className="contents" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <GitGraphDialog repoId={repo.id} repoName={repo.name} open={graphOpen} onOpenChange={setGraphOpen} />
      </div>
    </div>
  );
}

function RegisterRepoCard({ onRegistered }: { onRegistered: (repo: RepoView) => void }) {
  const [where, setWhere] = useState<"local" | "remote">("local");
  const [hosts, setHosts] = useState<RemoteHost[] | null>(null);
  const [host, setHost] = useState<string | undefined>(undefined);
  const [path, setPath] = useState("");
  const [browsing, setBrowsing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (where !== "remote" || hosts) return;
    void attempt(api.getRemoteHosts()).then((list) => {
      setHosts(list ?? []);
      if (list?.[0] && !host) setHost(list[0].host);
    });
  }, [where, hosts, host]);

  const current = hosts?.find((h) => h.host === host);
  const register = async (p: string) => {
    if (!p.trim() || (where === "remote" && !host)) return;
    setBusy(true);
    const repo = await attempt(
      api.registerRepo({ path: p.trim(), host: where === "remote" ? host : null }),
    );
    setBusy(false);
    if (repo) {
      setPath("");
      onRegistered(repo);
    }
  };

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
                options={(hosts ?? []).map((h) => ({
                  value: h.host,
                  label: h.hostname && h.hostname !== h.host ? `${h.host} (${h.hostname})` : h.host,
                }))}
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

const FILTER_KEY = "slaves.repoLabelFilter";
/** Filter value for repos without any label (labels can't contain control characters, so no clash). */
const NO_LABEL = "\u0000none";
const SUGGESTED_LABELS = ["Personal", "Company"];

/** Every label in use (first spelling wins, case-insensitive), with how many repos have it. */
function collectLabels(repos: Repo[]): { label: string; count: number }[] {
  const byKey = new Map<string, { label: string; count: number }>();
  for (const repo of repos) {
    for (const label of repo.labels) {
      const entry = byKey.get(label.toLowerCase());
      if (entry) entry.count++;
      else byKey.set(label.toLowerCase(), { label, count: 1 });
    }
  }
  return [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base", numeric: true }));
}

function FilterChip({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex h-6 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-(--color-focus)",
        active ? "border-ink bg-ink text-paper" : "border-rule bg-surface text-ink-2 hover:border-rule-strong hover:text-ink",
      )}
    >
      {children}
      <span className={cn("num text-[10px]", active ? "text-paper/70" : "text-muted-foreground")}>{count}</span>
    </button>
  );
}

/** Add / remove a repo's labels. Saves on every change; suggests labels other repos already use. */
function LabelsEditor({
  repo,
  allLabels,
  onSave,
}: {
  repo: Repo;
  allLabels: string[];
  onSave: (labels: string[]) => Promise<unknown>;
}) {
  const [draft, setDraft] = useState("");
  const colorOf = useLabelColor();
  const has = (label: string) => repo.labels.some((l) => l.toLowerCase() === label.toLowerCase());
  const suggestions = (allLabels.length ? allLabels : SUGGESTED_LABELS).filter((l) => !has(l));
  const add = async (raw: string) => {
    const label = raw.trim().replace(/\s+/g, " ");
    if (!label || has(label)) return setDraft("");
    // Reuse the spelling other repos already have, so "company" and "Company" stay one label.
    const existing = allLabels.find((l) => l.toLowerCase() === label.toLowerCase());
    if (await onSave([...repo.labels, existing ?? label])) setDraft("");
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`labels-${repo.id}`}>Labels</Label>
      {repo.labels.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {repo.labels.map((label) => (
            <Badge
              key={label}
              variant="default"
              className="label-tint gap-0.5 pr-1 pl-0"
              {...labelColorAttr(colorOf(label))}
            >
              <LabelColorPicker label={label} color={colorOf(label)}>
                <button
                  type="button"
                  aria-label={`Change colour of label ${label}`}
                  title="Change colour"
                  className="-my-0.5 flex h-5 cursor-pointer items-center gap-1 rounded-full pr-0.5 pl-2 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
                >
                  <TagIcon className={cn("size-3", colorOf(label) === "gray" ? "text-muted-foreground" : "opacity-80")} />
                  {label}
                </button>
              </LabelColorPicker>
              <button
                type="button"
                aria-label={`Remove label ${label}`}
                onClick={() => void onSave(repo.labels.filter((l) => l !== label))}
                className="flex size-4 cursor-pointer items-center justify-center rounded-full opacity-70 transition-colors hover:bg-paper hover:text-ink hover:opacity-100"
              >
                <XIcon className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add(draft);
        }}
      >
        <Input
          id={`labels-${repo.id}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add a label, e.g. Personal or Company"
          maxLength={40}
        />
        <Button type="submit" variant="outline" disabled={!draft.trim()}>
          <PlusIcon /> Add
        </Button>
      </form>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-muted-foreground">Quick add:</span>
          {suggestions.map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => void add(label)}
              className="flex h-5 cursor-pointer items-center gap-1 rounded-full border border-dashed border-rule-strong px-2 text-[11px] text-ink-2 transition-colors hover:border-ink hover:text-ink"
            >
              <PlusIcon className="size-3" />
              {label}
            </button>
          ))}
        </div>
      )}
      <span className="text-[11px] text-muted-foreground">
        Only for keeping track here (filter the list above); never sent to the agent. Click a label to pick its colour.
      </span>
    </div>
  );
}

function RepoCard({
  repo,
  allLabels,
  expanded,
  onToggle,
  onChange,
  onDeleted,
}: {
  repo: RepoView;
  allLabels: string[];
  expanded: boolean;
  /** Collapses / expands the card; without it (a repo opened from the grid) the card stays open. */
  onToggle?: () => void;
  onChange: (repo: Repo | RepoView) => void;
  onDeleted: () => void;
}) {
  const unreachable = repo.availability.state === "unreachable";
  // A repo on this machine without a usable folder here (from cloud sync, or moved): set its path.
  const pathMissing = !repo.host && (repo.needsPath || repo.availability.state === "path-missing");
  const locked = unreachable || pathMissing;
  // The header toggles the card in list view; a repo opened from the grid has nothing to toggle.
  const HeaderTag = onToggle ? "button" : "div";
  const [settingPath, setSettingPath] = useState(false);
  const colorOf = useLabelColor();
  const [checking, setChecking] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const checkAgain = async () => {
    setChecking(true);
    const fresh = await attempt(api.checkRepo(repo.id));
    setChecking(false);
    if (fresh) onChange(fresh);
  };
  const [name, setName] = useState(repo.name);
  useEffect(() => setName(repo.name), [repo.name]);
  const folderName = repo.path.split(/[\\/]/).filter(Boolean).pop() ?? repo.id;
  const [branch, setBranch] = useState(repo.defaultBranch);
  useEffect(() => setBranch(repo.defaultBranch), [repo.defaultBranch]);

  const patch = async (body: Parameters<typeof api.updateRepo>[1]) => {
    const updated = await attempt(api.updateRepo(repo.id, body));
    if (updated) onChange(updated);
    return updated;
  };

  return (
    <Card id={`repo-${repo.id}`} className={cn("scroll-mt-4", locked && "bg-paper-2/60")} aria-disabled={locked || undefined}>
      <CardHeader className={cn(!expanded && "border-b-0")}>
        <HeaderTag
          {...(onToggle
            ? { type: "button", onClick: onToggle, "aria-expanded": expanded, "aria-controls": `repo-body-${repo.id}` }
            : {})}
          className={cn(
            "-my-1 flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 rounded-md py-1 text-left sm:flex-nowrap",
            onToggle && "cursor-pointer",
            locked && "opacity-55",
          )}
        >
          {onToggle && (
            <ChevronRightIcon
              className={cn("size-4 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")}
            />
          )}
          <FolderGit2Icon className="size-4 shrink-0 text-muted-foreground" />
          <CardTitle className="min-w-0 truncate sm:shrink-0">{repo.name}</CardTitle>
          {!locked && (
            <Tooltip content="Commit graph (all branches)">
              <span
                role="button"
                tabIndex={0}
                aria-label={`Open the commit graph of ${repo.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setGraphOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    setGraphOpen(true);
                  }
                }}
                className="-my-1 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-paper-2 hover:text-signal-ink focus-visible:outline-2 focus-visible:outline-(--color-focus)"
              >
                <GitGraphIcon className="size-3.5" />
              </span>
            </Tooltip>
          )}
          {repo.labels.map((label) => (
            <LabelBadge key={label} label={label} color={colorOf(label)} className="shrink-0" />
          ))}
          {pathMissing && (
            <Badge variant="warning" className="shrink-0">
              path not set on {thisMachine}
            </Badge>
          )}
          {repo.host && (
            <Badge variant="outline" className="shrink-0 gap-1 font-mono" title={`On ${repo.host} (SSH)`}>
              <ServerIcon className="size-3" />
              {repo.host}
            </Badge>
          )}
          <span className="min-w-0 truncate font-mono text-[11px] text-muted-foreground max-sm:basis-full" title={repo.path}>
            {repo.path}
          </span>
          {!expanded && (
            <span className="ml-auto hidden shrink-0 items-center gap-1.5 sm:flex">
              <Badge variant="outline" className="font-mono">
                {repo.defaultBranch}
              </Badge>
              <span
                className={cn("text-[11px]", repo.accountChain.length ? "text-muted-foreground" : "text-danger-ink")}
                title={repo.accountChain.join(" → ")}
              >
                {repo.accountChain.length ? repo.accountChain.join(" → ") : "No accounts"}
              </span>
            </span>
          )}
        </HeaderTag>
        {unreachable && (
          <>
            <Tooltip
              content={
                <>
                  <span className="font-medium">Unable to load the repo at this time.</span>
                  {repo.availability.message && <span className="mt-0.5 block text-paper/75">{repo.availability.message}</span>}
                  <span className="mt-0.5 block text-paper/75">Tasks for it wait and start once it&apos;s back.</span>
                </>
              }
            >
              <span
                tabIndex={0}
                role="img"
                aria-label="Unable to load the repo at this time"
                className="flex size-7 shrink-0 cursor-help items-center justify-center rounded-full text-warning-ink focus-visible:outline-2 focus-visible:outline-(--color-focus)"
              >
                <AlertTriangleIcon className="size-4" />
              </span>
            </Tooltip>
            <Button size="sm" variant="ghost" disabled={checking} onClick={() => void checkAgain()}>
              {checking ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Check again
            </Button>
          </>
        )}
        {pathMissing && !expanded && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              onToggle?.();
              setSettingPath(true);
            }}
          >
            <FolderOpenIcon /> <span className="max-sm:sr-only">Set the path</span>
          </Button>
        )}
        {repo.availability.state === "checking" && (
          <Loader2Icon className="size-3.5 shrink-0 animate-spin text-muted-foreground" aria-label="Checking the repo" />
        )}
        <ConfirmButton
          size="sm"
          variant="ghost"
          className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
          title={`Remove ${repo.name}?`}
          description="Unregisters the repository and deletes its prompts from .data/knowledge. Your repository on disk is not touched."
          confirmLabel="Remove"
          onConfirm={async () => {
            // Not attempt(): a refusal (tasks still in the queue) is thrown so the dialog shows it.
            await api.deleteRepo(repo.id);
            onDeleted();
          }}
        >
          <Trash2Icon /> <span className="max-sm:sr-only">Remove</span>
        </ConfirmButton>
      </CardHeader>
      {/* Hidden, not unmounted: an unsaved repo prompt survives collapsing. */}
      <CardContent id={`repo-body-${repo.id}`} hidden={!expanded}>
        {unreachable && (
          <p className="mb-4 flex items-start gap-1.5 rounded-md bg-warning-soft px-2.5 py-1.5 text-xs text-warning-ink">
            <AlertTriangleIcon className="mt-px size-3.5 shrink-0" />
            Unable to load the repo at this time. Its settings are locked until it&apos;s reachable again.
          </p>
        )}
        {/* Outside the locked settings: a folder that moved (unreachable) is fixed right here. */}
        {!repo.host && !pathMissing && <RepoFolderEditor repo={repo} onChange={onChange} />}
        <div className="relative">
        <fieldset
          disabled={locked}
          aria-hidden={pathMissing || undefined}
          className={cn(
            "grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-2",
            locked && "opacity-55",
            pathMissing && "pointer-events-none select-none",
          )}
        >
        <div className="flex flex-col gap-4">
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim() !== repo.name) void patch({ name: name.trim() });
            }}
          >
            <Label htmlFor={`name-${repo.id}`}>Name</Label>
            <div className="flex gap-2">
              <Input
                id={`name-${repo.id}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={folderName}
                maxLength={100}
              />
              <Button type="submit" variant="outline" disabled={name.trim() === repo.name}>
                Save
              </Button>
            </div>
            <span className="text-[11px] text-muted-foreground">
              Only how it shows in this app; the folder on disk keeps its name. Blank goes back to “{folderName}”.
            </span>
          </form>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`branch-${repo.id}`}>Base branch (a task&apos;s diff compares to it when the agent moves to another branch)</Label>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (branch.trim() && branch !== repo.defaultBranch) void patch({ defaultBranch: branch.trim() });
              }}
            >
              <Input
                id={`branch-${repo.id}`}
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="font-mono text-xs"
              />
              <Button type="submit" variant="outline" disabled={!branch.trim() || branch === repo.defaultBranch}>
                Save
              </Button>
            </form>
          </div>
          <LabelsEditor repo={repo} allLabels={allLabels} onSave={(labels) => patch({ labels })} />
          <ChainEditor repo={repo} onSave={(chain) => patch({ accountChain: chain })} />
          <CommitterEditor repo={repo} onSave={patch} />
          <GithubIssuesEditor repo={repo} onSave={patch} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <RepoPromptsEditor repoId={repo.id} />
          <RepoScriptsPanel repoId={repo.id} active={expanded && !locked} />
        </div>
        </fieldset>
        {pathMissing && (
          <RepoPathOverlay repo={repo} editing={settingPath} onEditing={setSettingPath} onFixed={onChange} onHidden={onDeleted} />
        )}
        </div>
      </CardContent>
      <GitGraphDialog repoId={repo.id} repoName={repo.name} open={graphOpen} onOpenChange={setGraphOpen} />
    </Card>
  );
}

/**
 * The repo's folder on this computer, changeable at any time (one registered from the wrong folder,
 * or moved). Picking a folder in the browser only fills the field; Change checks and saves it.
 */
function RepoFolderEditor({ repo, onChange }: { repo: RepoView; onChange: (repo: RepoView) => void }) {
  const [path, setPath] = useState(repo.path);
  useEffect(() => setPath(repo.path), [repo.path]);
  const [browsing, setBrowsing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = path.trim() !== "" && path.trim() !== repo.path;
  const save = async () => {
    if (!changed) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await api.setRepoPath(repo.id, path.trim()));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="mb-5 flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Label htmlFor={`folder-${repo.id}`}>Folder on {thisMachine}</Label>
      <div className="flex gap-2">
        <Input
          id={`folder-${repo.id}`}
          value={path}
          onChange={(e) => {
            setPath(e.target.value);
            setError(null);
          }}
          className="font-mono text-xs"
          placeholder={MACHINE === "PC" ? "C:\\Users\\you\\code\\my-repo" : "/Users/you/code/my-repo"}
          spellCheck={false}
        />
        <Button variant="outline" onClick={() => setBrowsing(true)} aria-label="Browse folders" disabled={busy}>
          <FolderOpenIcon />
        </Button>
        <Button type="submit" variant="outline" disabled={!changed || busy}>
          {busy && <Loader2Icon className="animate-spin" />} Change
        </Button>
      </div>
      {error ? (
        <p className="text-xs break-words text-danger-ink">{error}</p>
      ) : (
        <span className="text-[11px] text-muted-foreground">
          Pointed at the wrong repo, or moved it? Pick its folder here. Labels, accounts, prompts and scripts stay.
        </span>
      )}
      <FolderBrowserDialog
        open={browsing}
        onOpenChange={setBrowsing}
        onPick={(picked) => {
          setPath(picked);
          setError(null);
        }}
      />
    </form>
  );
}

/**
 * Over a path-missing repo's settings (dimmed, not clickable underneath): one action, "Set the path
 * on this Mac/PC", or "Hide on this Mac/PC" for a repo that only belongs on the other computer. The
 * overlay stays while you edit the path and goes only once the new one checks out.
 */
function RepoPathOverlay({
  repo,
  editing,
  onEditing,
  onFixed,
  onHidden,
}: {
  repo: RepoView;
  editing: boolean;
  onEditing: (editing: boolean) => void;
  onFixed: (repo: RepoView) => void;
  onHidden: () => void;
}) {
  const [path, setPath] = useState(repo.needsPath ? "" : repo.path);
  const [browsing, setBrowsing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hideHere = async () => {
    if (!PLATFORM_HERE) return;
    setBusy(true);
    setError(null);
    try {
      await api.setVisibility({ kind: "repo", id: repo.id, hidden: true, platform: PLATFORM_HERE });
      // Pages remember what they last showed: forget it, so the hidden repo doesn't flash on the next visit.
      clearApiCache();
      void refreshRepoNames();
      onHidden();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const save = async (value: string) => {
    if (!value.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const fixed = await api.setRepoPath(repo.id, value.trim());
      onEditing(false);
      onFixed(fixed);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="absolute inset-0 z-10 flex items-start justify-center p-2 pt-6 sm:p-6">
      <div className="flex w-full max-w-md flex-col gap-3 rounded-xl border border-rule bg-surface p-4 shadow-float">
        <div className="flex items-start gap-2">
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning-ink" />
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[13px] font-medium">
              {repo.needsPath ? `${repo.name} isn't on ${thisMachine} yet` : `${repo.name}'s folder isn't found on ${thisMachine}`}
            </span>
            {repo.availability.message && !repo.needsPath && (
              <span className="text-xs break-all text-muted-foreground">{repo.availability.message}</span>
            )}
            {repo.needsPath && (
              <span className="text-xs text-muted-foreground">
                It came from another computer (there: <code className="font-mono break-all">{repo.path}</code>). Its tasks wait
                until it has a folder here.
              </span>
            )}
          </div>
        </div>
        {editing ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save(path);
            }}
          >
            <Label htmlFor={`repo-path-${repo.id}`}>Folder on {thisMachine}</Label>
            <div className="flex gap-2">
              <Input
                id={`repo-path-${repo.id}`}
                value={path}
                onChange={(e) => setPath(e.target.value)}
                className="font-mono text-xs"
                placeholder={MACHINE === "PC" ? "C:\\Users\\you\\code\\my-repo" : "/Users/you/code/my-repo"}
                autoFocus
                spellCheck={false}
              />
              <Button variant="outline" onClick={() => setBrowsing(true)} aria-label="Browse folders">
                <FolderOpenIcon />
              </Button>
            </div>
            {error && <p className="text-xs break-words text-danger-ink">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => onEditing(false)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={!path.trim() || busy}>
                {busy && <Loader2Icon className="animate-spin" />} Check and save
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <Button className="whitespace-nowrap" onClick={() => onEditing(true)}>
                <FolderOpenIcon /> Set the path on {thisMachine}
              </Button>
              {PLATFORM_HERE && (
                <Button
                  variant="ghost"
                  className="whitespace-nowrap"
                  disabled={busy}
                  title={`Hides ${repo.name} on every ${MACHINE}, not on your other computer. Settings → Security shows it again.`}
                  onClick={() => void hideHere()}
                >
                  <EyeOffIcon /> Hide on {thisMachine}
                </Button>
              )}
            </div>
            {error && <p className="text-xs break-words text-danger-ink">{error}</p>}
          </div>
        )}
      </div>
      <FolderBrowserDialog
        open={browsing}
        onOpenChange={setBrowsing}
        onPick={(picked) => {
          setPath(picked);
          void save(picked);
        }}
      />
    </div>
  );
}

const DEFAULT_COMMITTER = "__default__";

/** "Work · Name <email>", or just "Name <email>" when the committer has no label. */
function committerText(c: Committer): string {
  const identity = `${c.name} <${c.email}>`;
  return c.label ? `${c.label} · ${identity}` : identity;
}

/** Author + committer for every commit on this repo's tasks: one of the committers saved in Settings. */
function CommitterEditor({
  repo,
  onSave,
}: {
  repo: Repo;
  onSave: (body: { committerId: string | null }) => Promise<unknown>;
}) {
  const { data: settings } = useApi<Settings>(() => api.getSettings(), [], "settings");
  const committers = settings?.committers ?? [];
  const fallback = committers.find((c) => c.id === settings?.defaultCommitterId);
  // A deleted committer falls back to the default, same as the server does.
  const picked = committers.some((c) => c.id === repo.committerId) ? (repo.committerId as string) : DEFAULT_COMMITTER;

  return (
    <div className="flex flex-col gap-1.5">
      <Label>Commit as</Label>
      <Select
        aria-label="Commit as"
        value={picked}
        disabled={!settings}
        onValueChange={(v) => void onSave({ committerId: v === DEFAULT_COMMITTER ? null : v })}
        options={[
          {
            value: DEFAULT_COMMITTER,
            label: fallback ? `Default: ${committerText(fallback)}` : "Default: your git config",
          },
          ...committers.map((c) => ({ value: c.id, label: committerText(c) })),
        ]}
      />
      <span className="text-[11px] text-muted-foreground">
        Author and committer of every commit on this repo&apos;s tasks. Add or change committers and the default in{" "}
        <a href="#/settings" className="text-signal-ink hover:underline">
          Settings
        </a>
        .
      </span>
    </div>
  );
}

const ISSUE_MODES: { value: GithubIssueMode; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "mine", label: "Opened by me" },
  { value: "assigned", label: "Assigned to me" },
  { value: "label", label: "With label…" },
  { value: "any", label: "Any open issue" },
];

function minutesAgo(at: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60_000));
  return minutes === 0 ? "just now" : `${minutes} min ago`;
}

/** Which new GitHub issues become queued tasks for this repo (checked while Settings' issue polling is on). */
function GithubIssuesEditor({
  repo,
  onSave,
}: {
  repo: Repo;
  onSave: (body: UpdateRepoRequest) => Promise<unknown>;
}) {
  const rule = repo.githubIssues;
  // "With label…" is picked locally first: it's only saved once there's a label to save with it.
  const [mode, setMode] = useState<GithubIssueMode>(rule.mode);
  const [label, setLabel] = useState(rule.label ?? "");
  const [template, setTemplate] = useState(rule.template);
  useEffect(() => setMode(rule.mode), [rule.mode]);
  useEffect(() => setLabel(rule.label ?? ""), [rule.label]);
  useEffect(() => setTemplate(rule.template), [rule.template]);
  const { data: status, setData: setStatus } = useApi(() => api.githubIssueStatus(repo.id), [repo.id, rule.mode, rule.label]);
  const [checking, setChecking] = useState(false);
  // What the last "Check for issues" click did: "Queued 3 issues", "No issues to queue" (cleared when the rule changes).
  const [checked, setChecked] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: cleared whenever the repo or its rule changes
  useEffect(() => setChecked(null), [repo.id, rule.mode, rule.label]);
  const checkNow = async () => {
    setChecking(true);
    const result = await attempt(api.checkGithubIssues(repo.id));
    setChecking(false);
    if (!result) return;
    setStatus(result);
    setChecked(
      result.error ? null : result.queued === 0 ? "No issues to queue" : `Queued ${result.queued} issue${result.queued === 1 ? "" : "s"}`,
    );
  };

  const pickMode = (next: GithubIssueMode) => {
    setMode(next);
    if (next !== "label") void onSave({ githubIssues: { mode: next } });
    else if (label.trim()) void onSave({ githubIssues: { mode: next, label: label.trim() } });
  };
  const statusText = !status
    ? null
    : status.error
      ? status.error
      : checked && status.slug
        ? `${status.slug} · ${checked}`
        : !status.polling
          ? "Issue polling is off in Settings"
          : status.slug && status.lastPollAt
            ? `${status.slug} · checked ${minutesAgo(status.lastPollAt)}`
            : null;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <Label>GitHub issues</Label>
        <Tooltip content="New issues that match this rule become queued tasks for this repo. Issues opened before you turned this on are never imported automatically; Check for issues queues every open one that matches (Off = any open issue), even one queued before, unless it is on the queue now.">
          <button
            type="button"
            aria-label="About GitHub issue import"
            className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:text-ink"
          >
            <CircleHelpIcon className="size-3.5" />
          </button>
        </Tooltip>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="Import issues" value={mode} onValueChange={(v) => pickMode(v as GithubIssueMode)} options={ISSUE_MODES} />
        <Button
          type="button"
          variant="outline"
          className="whitespace-nowrap"
          disabled={checking || (mode === "label" && rule.mode !== "label")}
          onClick={() => void checkNow()}
        >
          {checking ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Check for issues
        </Button>
      </div>
      {mode === "any" && <span className="text-[11px] text-muted-foreground">Anyone can open an issue on a public repo.</span>}
      {mode === "label" && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (label.trim()) void onSave({ githubIssues: { mode: "label", label: label.trim() } });
          }}
        >
          <Input
            aria-label="Issue label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label, e.g. ai"
            maxLength={50}
            className="min-w-0"
          />
          <Button
            type="submit"
            variant="outline"
            disabled={!label.trim() || (rule.mode === "label" && label.trim() === rule.label)}
          >
            Save
          </Button>
        </form>
      )}
      {mode !== "off" && (
        <>
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void onSave({ githubIssues: { template } });
            }}
          >
            <Textarea
              aria-label="Task message template"
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              rows={6}
              maxLength={20000}
              className="font-mono text-xs"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">
                <span className="font-mono">{"{number} {title} {body} {url}"}</span> are filled in.
                {template !== DEFAULT_ISSUE_TEMPLATE && (
                  <>
                    {" "}
                    <button type="button" className="text-signal-ink hover:underline" onClick={() => setTemplate(DEFAULT_ISSUE_TEMPLATE)}>
                      Reset
                    </button>
                  </>
                )}
              </span>
              <Button type="submit" variant="outline" disabled={template === rule.template}>
                Save
              </Button>
            </div>
          </form>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink select-none">
            <Switch
              checked={rule.closeOnFinish}
              onCheckedChange={(closeOnFinish) => void onSave({ githubIssues: { closeOnFinish } })}
            />
            Close the issue when I mark the task finished
          </label>
        </>
      )}
      {(mode !== "off" || checked || status?.error) && statusText && (
        <span className="text-[11px] break-words text-muted-foreground">{statusText}</span>
      )}
    </div>
  );
}

function ChainEditor({ repo, onSave }: { repo: Repo; onSave: (chain: string[]) => Promise<unknown> }) {
  const accounts = useStore((s) => s.accounts);
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const [chain, setChain] = useState(repo.accountChain);
  useEffect(() => setChain(repo.accountChain), [repo.accountChain]);
  // Only accounts on the repo's own machine can run its tasks.
  const available = accounts.filter((a) => !chain.includes(a.id) && (a.host ?? null) === (repo.host ?? null));

  const save = async (next: string[]) => {
    const previous = chain;
    setChain(next);
    if (!(await onSave(next))) setChain(previous);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Label>Account chain (first available runs the task)</Label>
      {chain.length === 0 ? (
        <p className="rounded-lg border border-dashed border-rule-strong p-2.5 text-xs text-muted-foreground">
          No accounts yet. Tasks for this repo can&apos;t run until you add one.
        </p>
      ) : (
        <SortableList
          items={chain}
          getId={(id) => id}
          onReorder={(ids) => void save(ids)}
          renderItem={(id, handle) => {
            const account = byId.get(id);
            const position = chain.indexOf(id) + 1;
            return (
              <div className="flex items-center gap-2 rounded-lg border border-rule bg-surface px-2.5 py-2 transition-colors hover:border-rule-strong">
                {handle}
                <span className="w-4 text-center font-mono text-[11px] text-muted-foreground">{position}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{id}</span>
                {account ? (
                  <>
                    <ProviderLabel provider={account.provider} />
                    <AccountStatusBadge account={account} />
                  </>
                ) : (
                  <Badge variant="destructive">missing</Badge>
                )}
                <Button
                  size="icon-sm"
                  variant="ghost"
                  title="Remove from chain"
                  onClick={() => void save(chain.filter((c) => c !== id))}
                >
                  <XIcon />
                </Button>
              </div>
            );
          }}
        />
      )}
      {available.length > 0 && (
        <Select
          aria-label="Add account to chain"
          value={undefined}
          placeholder="+ Add account to chain"
          onValueChange={(v) => void save([...chain, v])}
          options={available.map((a) => ({ value: a.id, label: a.label }))}
        />
      )}
      {repo.host ? (
        <RemoteAccountActions repo={repo} chain={chain} onAdded={(id) => void save([...chain, id])} />
      ) : (
        accounts.every((a) => a.host) && (
          <p className="text-xs text-muted-foreground">
            Add accounts on the{" "}
            <a href="#/settings" className="text-signal-ink hover:underline">
              Settings
            </a>{" "}
            page first.
          </p>
        )
      )}
    </div>
  );
}

/**
 * A remote repo can only use accounts that run on its host. Offer to create them right here:
 * they use the login that's already on the server, so there's nothing else to set up.
 */
/** A new remote account's label ends with its CLI: `box-claude`, `box-cursor`, `box-gemini`. */
const LABEL_SUFFIX: Record<ProviderId, string> = { "claude-code": "claude", "cursor-agent": "cursor", antigravity: "gemini" };

function RemoteAccountActions({
  repo,
  chain,
  onAdded,
}: {
  repo: Repo;
  chain: string[];
  onAdded: (accountId: string) => void;
}) {
  const accounts = useStore((s) => s.accounts);
  const host = repo.host as string;
  const onHost = accounts.filter((a) => a.host === host);
  const missing = (["claude-code", "cursor-agent", "antigravity"] as const).filter((p) => !onHost.some((a) => a.provider === p));
  const [busy, setBusy] = useState<string | null>(null);

  const add = async (provider: ProviderId) => {
    const base = `${host.split(".")[0]?.toLowerCase().replace(/[^a-z0-9_-]/g, "-") || "remote"}-${LABEL_SUFFIX[provider]}`;
    let label = base;
    for (let n = 2; accounts.some((a) => a.id === label); n++) label = `${base}-${n}`;
    setBusy(provider);
    const account = await attempt(api.createAccount({ label, provider, host }));
    setBusy(null);
    if (account) onAdded(account.id);
  };

  if (missing.length === 0 && onHost.every((a) => chain.includes(a.id))) return null;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-rule-strong p-2.5">
      {onHost.length === 0 && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Tasks for this repo run on <code className="font-mono text-ink-2">{host}</code>, so they need an account that
          runs there. Your accounts on {thisMachine} can&apos;t be used. It uses the Claude / Cursor / Gemini login that&apos;s already
          on the server.
        </p>
      )}
      {missing.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {missing.map((provider) => (
            <Button key={provider} size="sm" variant="outline" disabled={busy !== null} onClick={() => void add(provider)}>
              {busy === provider ? <Loader2Icon className="animate-spin" /> : <PlusIcon />}
              {PROVIDER_SHORT_NAMES[provider]} on {host}
            </Button>
          ))}
        </div>
      )}
      {missing.includes("cursor-agent") && (
        <p className="text-[11px] text-muted-foreground">
          Cursor on a server needs a recent <code className="font-mono">cursor-agent</code> (run{" "}
          <code className="font-mono">cursor-agent update</code> there).
        </p>
      )}
    </div>
  );
}
