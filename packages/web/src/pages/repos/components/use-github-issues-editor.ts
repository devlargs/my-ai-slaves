import type { GithubIssueMode, Repo, UpdateRepoRequest } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { api, attempt } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { issueCheckText, issueStatusText } from "../repos.utils";

export interface GithubIssuesEditorState {
  mode: GithubIssueMode;
  pickMode: (next: GithubIssueMode) => void;
  label: string;
  setLabel: (label: string) => void;
  template: string;
  setTemplate: (template: string) => void;
  checking: boolean;
  checked: string | null;
  checkNow: () => Promise<void>;
  statusError: string | null;
  statusText: string | null;
}

export function useGithubIssuesEditor(
  repo: Repo,
  onSave: (body: UpdateRepoRequest) => Promise<unknown>,
): GithubIssuesEditorState {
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
    setChecked(issueCheckText(result));
  };

  const pickMode = (next: GithubIssueMode) => {
    setMode(next);
    if (next !== "label") void onSave({ githubIssues: { mode: next } });
    else if (label.trim()) void onSave({ githubIssues: { mode: next, label: label.trim() } });
  };

  return {
    mode,
    pickMode,
    label,
    setLabel,
    template,
    setTemplate,
    checking,
    checked,
    checkNow,
    statusError: status?.error ?? null,
    statusText: issueStatusText(status, checked),
  };
}
