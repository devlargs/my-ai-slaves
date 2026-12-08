import { useEffect, useState } from "react";
import { errorMessage } from "@/components/git-graph/git-graph.utils";
import type { ActionSpec } from "@/components/git-graph/menu.types";
import { fieldsReady, initialValues, trimValues } from "@/components/git-graph/menu.utils";

export interface ActionDialogState {
  values: Record<string, string>;
  setValue: (key: string, value: string) => void;
  busy: boolean;
  error: string | null;
  ready: boolean;
  submit: () => Promise<void>;
}

/** The action dialog's form: its values (reset for each new spec), and running the spec. */
export function useActionDialog(spec: ActionSpec | null, onClose: () => void): ActionDialogState {
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setValues(initialValues(spec?.fields));
    setError(null);
    setBusy(false);
  }, [spec]);
  const ready = fieldsReady(spec?.fields, values);
  const submit = async (): Promise<void> => {
    if (!spec || !ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await spec.run(trimValues(values));
      onClose();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };
  const setValue = (key: string, value: string): void => setValues((v) => ({ ...v, [key]: value }));
  return { values, setValue, busy, error, ready, submit };
}
