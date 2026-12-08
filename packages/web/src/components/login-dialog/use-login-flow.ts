import type { LoginState, LoginStatus } from "@my-ai-slaves/shared";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { codeRejected, flowStatus, isFinal, startErrorText } from "@/components/login-dialog/login-dialog.utils";
import { api, attempt } from "@/lib/api";
import { ws } from "@/lib/store";

export interface LoginFlowModel {
  login: LoginState | null;
  status: LoginStatus;
  /** The login couldn't even start (the server said why). */
  startError: string | null;
  code: string;
  setCode: (code: string) => void;
  showCode: boolean;
  openCode: () => void;
  submitting: boolean;
  submitCode: (e: FormEvent) => Promise<void>;
  showDetails: boolean;
  toggleDetails: () => void;
  retry: () => void;
}

/** One login for the account (again on Try again), followed over the socket; cancelled when the dialog closes early. */
export function useLoginFlow(accountId: string): LoginFlowModel {
  const [attemptNo, setAttemptNo] = useState(0);
  const [login, setLogin] = useState<LoginState | null>(null);
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const latest = useRef<LoginState | null>(null);
  latest.current = login;

  // biome-ignore lint/correctness/useExhaustiveDependencies: one login per account and attempt; the rest is read through refs
  useEffect(() => {
    let loginId: string | null = null;
    let disposed = false;
    const early = new Map<string, LoginState>(); // updates that arrive before the POST returns
    setLogin(null);
    setStartError(null);
    setCode("");
    setShowCode(false);

    const off = ws.addListener((msg) => {
      if (msg.type !== "login.updated" || msg.login.accountId !== accountId) return;
      if (loginId === null) early.set(msg.login.loginId, msg.login);
      else if (msg.login.loginId === loginId) setLogin(msg.login);
    });

    api.loginAccount(accountId).then(
      (state) => {
        if (disposed) return;
        loginId = state.loginId;
        setLogin(early.get(state.loginId) ?? state);
      },
      (error: unknown) => {
        if (!disposed) setStartError(startErrorText(error));
      },
    );

    return () => {
      disposed = true;
      off();
      const current = latest.current;
      if (loginId && current && !isFinal(current.status)) void api.cancelLogin(loginId).catch(() => {});
    };
  }, [accountId, attemptNo]);

  // A rejected code: keep the code box open so you can try again.
  useEffect(() => {
    if (codeRejected(login?.message)) setShowCode(true);
  }, [login?.message]);

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    if (!login || !code.trim()) return;
    setSubmitting(true);
    const state = await attempt(api.submitLoginCode(login.loginId, code));
    setSubmitting(false);
    if (state) {
      setLogin(state);
      setCode("");
    }
  }

  return {
    login,
    status: flowStatus(login, startError),
    startError,
    code,
    setCode,
    showCode,
    openCode: () => setShowCode(true),
    submitting,
    submitCode,
    showDetails,
    toggleDetails: () => setShowDetails((v) => !v),
    retry: () => setAttemptNo((n) => n + 1),
  };
}
