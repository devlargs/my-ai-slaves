import { useEffect, useState } from "react";

export interface Copied {
  copied: boolean;
  copy: (text: string) => void;
}

/** Copies text to the clipboard and remembers it did, until `resetKey` changes. */
export function useCopied(resetKey: string): Copied {
  const [copied, setCopied] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when another commit is shown
  useEffect(() => setCopied(false), [resetKey]);
  const copy = (text: string): void => {
    void navigator.clipboard?.writeText(text).then(() => setCopied(true));
  };
  return { copied, copy };
}
