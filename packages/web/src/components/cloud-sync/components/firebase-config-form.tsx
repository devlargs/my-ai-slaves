import type { CloudStatus } from "@my-ai-slaves/shared";
import { SaveIcon } from "lucide-react";
import type { ReactElement } from "react";
import { CONFIG_FIELDS } from "@/components/cloud-sync/cloud-sync.types";
import { useFirebaseConfig } from "@/components/cloud-sync/use-firebase-config";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export interface FirebaseConfigFormProps {
  cloud: CloudStatus;
}

/** The Firebase project's web config (or a note that the environment sets it). */
export function FirebaseConfigForm({ cloud }: FirebaseConfigFormProps): ReactElement {
  const { draft, setField, busy, error, dirty, complete, save } = useFirebaseConfig(cloud);
  return (
    <form className="flex min-w-0 flex-col gap-3" onSubmit={(e) => void save(e)}>
      <span className="label-mono text-[11px] text-muted-foreground">Firebase web config</span>
      {CONFIG_FIELDS.map((f) => (
        <div key={f.key} className="flex flex-col gap-1.5">
          <Label htmlFor={`firebase-${f.key}`}>{f.label}</Label>
          <Input
            id={`firebase-${f.key}`}
            className="font-mono text-xs"
            value={draft[f.key]}
            onChange={(e) => setField(f.key, e.target.value)}
            disabled={cloud.configFromEnv}
            spellCheck={false}
            autoComplete="off"
          />
        </div>
      ))}
      {error && <p className="text-xs text-danger-ink">{error}</p>}
      {cloud.configFromEnv ? (
        <p className="text-xs text-muted-foreground">
          Set by the <code className="font-mono">SLAVES_FIREBASE_*</code> environment variables.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="outline" disabled={!dirty || !complete || busy}>
            <SaveIcon /> Save config
          </Button>
          <span className="text-[11px] text-muted-foreground">
            Firebase console → Project settings → Your apps. Stored only in{" "}
            <code className="font-mono">.data/cloud.json</code>.
          </span>
        </div>
      )}
    </form>
  );
}
