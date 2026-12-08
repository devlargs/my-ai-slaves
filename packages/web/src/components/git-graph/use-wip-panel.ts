import type { GitCommitRequest, MergeState, WorkingChanges } from "@my-ai-slaves/shared";
import { useEffect, useRef, useState } from "react";
import type { FileView } from "@/components/git-graph/files.types";
import type { WipSection } from "@/components/git-graph/details.types";
import { canCommitWip, mergeKey, wipCounts } from "@/components/git-graph/details.utils";
import { useToggleSet } from "@/components/git-graph/use-toggle-set";
import { api } from "@/lib/api";

export interface WipPanelInput {
  repoId: string;
  headCommit: string | null;
  changes: WorkingChanges | null;
  busy: boolean;
  onCommit: (input: GitCommitRequest) => Promise<boolean>;
  onComposeCommits: () => Promise<void>;
}

export interface WipPanelState {
  view: FileView;
  setView: (view: FileView) => void;
  closed: Set<WipSection>;
  toggleSection: (key: WipSection) => void;
  summary: string;
  setSummary: (summary: string) => void;
  description: string;
  setDescription: (description: string) => void;
  amend: boolean;
  toggleAmend: (on: boolean) => void;
  options: boolean;
  toggleOptions: () => void;
  noVerify: boolean;
  setNoVerify: (on: boolean) => void;
  composing: boolean;
  compose: () => void;
  total: number;
  staged: number;
  conflicts: number;
  merge: MergeState | null;
  canCommit: boolean;
  commit: () => Promise<void>;
}

/** The WIP panel's lists, its commit message (prefilled for a merge or an amend), and committing. */
export function useWipPanel({ repoId, headCommit, changes, busy, onCommit, onComposeCommits }: WipPanelInput): WipPanelState {
  const [view, setView] = useState<FileView>("path");
  const { closed, toggle: toggleSection } = useToggleSet<WipSection>();
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [amend, setAmend] = useState(false);
  const [options, setOptions] = useState(false);
  const [noVerify, setNoVerify] = useState(false);
  const [composing, setComposing] = useState(false);
  const { total, staged, conflicts } = wipCounts(changes);
  const merge = changes?.merge ?? null;

  // A merge starts from git's own message for it ("Merge branch 'x' into y"), unless something's written already.
  const mergeId = mergeKey(merge);
  const prefilled = useRef<{ summary: string; description: string } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when a merge starts or ends
  useEffect(() => {
    if (!merge) {
      // Aborted (or finished elsewhere): take the untouched merge message back out.
      const was = prefilled.current;
      prefilled.current = null;
      if (was) {
        setSummary((s) => (s === was.summary ? "" : s));
        setDescription((d) => (d === was.description ? "" : d));
      }
      return;
    }
    setAmend(false);
    if (summary.trim() || description.trim()) return;
    prefilled.current = { summary: merge.summary, description: merge.description };
    setSummary(merge.summary);
    setDescription(merge.description);
  }, [mergeId]);

  // Amending starts from the last commit's message (only when nothing's written yet).
  const toggleAmend = (on: boolean): void => {
    setAmend(on);
    if (!on || !headCommit || summary.trim() || description.trim()) return;
    api.getCommit(repoId, headCommit).then(
      (c) => {
        setSummary((s) => s || c.subject);
        setDescription((d) => d || c.body);
      },
      () => {},
    );
  };

  const canCommit = canCommitWip({ busy, summary, conflicts, staged, amend, merging: !!merge });
  const commit = async (): Promise<void> => {
    if (!canCommit) return;
    const ok = await onCommit({ summary: summary.trim(), description: description.trim() || undefined, amend: amend && !merge, noVerify });
    if (ok) {
      setSummary("");
      setDescription("");
      setAmend(false);
    }
  };

  const compose = (): void => {
    setComposing(true);
    void onComposeCommits().finally(() => setComposing(false));
  };

  return {
    view,
    setView,
    closed,
    toggleSection,
    summary,
    setSummary,
    description,
    setDescription,
    amend,
    toggleAmend,
    options,
    toggleOptions: () => setOptions((o) => !o),
    noVerify,
    setNoVerify,
    composing,
    compose,
    total,
    staged,
    conflicts,
    merge,
    canCommit,
    commit,
  };
}
