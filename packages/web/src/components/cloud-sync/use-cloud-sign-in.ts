import type { Dispatch, FormEvent, SetStateAction } from "react";
import { useState } from "react";
import type { SignInBusy } from "@/components/cloud-sync/cloud-sync.types";
import { runCloud } from "@/components/cloud-sync/use-cloud";
import { api } from "@/lib/api";

export interface CloudSignIn {
  email: string;
  setEmail: Dispatch<SetStateAction<string>>;
  password: string;
  setPassword: Dispatch<SetStateAction<string>>;
  busy: SignInBusy;
  error: string | null;
  submit: (create: boolean) => Promise<void>;
  onSubmit: (e: FormEvent) => void;
}

/** The sign-in form: email, password, and signing in or creating the account. */
export function useCloudSignIn(): CloudSignIn {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<SignInBusy>(null);
  const [error, setError] = useState<string | null>(null);
  const submit = async (create: boolean) => {
    setBusy(create ? "create" : "sign-in");
    setError(null);
    const message = await runCloud(() => api.cloudSignIn({ email: email.trim(), password, create }));
    setBusy(null);
    // The password stays only in this form, and only until it's sent.
    if (!message) setPassword("");
    setError(message);
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(false);
  };
  return { email, setEmail, password, setPassword, busy, error, submit, onSubmit };
}
