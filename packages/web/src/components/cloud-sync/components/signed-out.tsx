import type { CloudStatus } from "@my-ai-slaves/shared";
import { Loader2Icon, LogInIcon, UserPlusIcon } from "lucide-react";
import type { ReactElement } from "react";
import { canSignIn } from "@/components/cloud-sync/cloud-sync.utils";
import { FirebaseConfigForm } from "@/components/cloud-sync/components/firebase-config-form";
import { FormError } from "@/components/cloud-sync/components/form-error";
import { useCloudSignIn } from "@/components/cloud-sync/use-cloud-sign-in";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export interface SignedOutProps {
  cloud: CloudStatus;
}

/** Signed out: the sign-in form beside the Firebase config. */
export function SignedOut({ cloud }: SignedOutProps): ReactElement {
  const { email, setEmail, password, setPassword, busy, error, submit, onSubmit } = useCloudSignIn();
  const ready = cloud.config !== null;
  const enabled = canSignIn(ready, email, password, busy !== null);
  const shownError = error ?? cloud.error;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-2">
      <form className="flex min-w-0 flex-col gap-3" onSubmit={onSubmit}>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cloud-email">Email</Label>
          <Input
            id="cloud-email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={!ready}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cloud-password">Password</Label>
          <Input
            id="cloud-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={!ready}
          />
        </div>
        {shownError && <FormError message={shownError} className="text-xs text-danger-ink" />}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!enabled}>
            {busy === "sign-in" ? <Loader2Icon className="animate-spin" /> : <LogInIcon />} Sign in
          </Button>
          <Button variant="outline" disabled={!enabled} onClick={() => void submit(true)}>
            {busy === "create" ? <Loader2Icon className="animate-spin" /> : <UserPlusIcon />} Create account
          </Button>
        </div>
        {!ready && <p className="text-xs text-muted-foreground">Fill in your Firebase project&apos;s config first.</p>}
        <p className="text-[11px] text-muted-foreground">
          Your password goes to this app&apos;s own server once, which signs in to Firebase. It is never saved; only
          Firebase&apos;s login token is, in <code className="font-mono">.data/cloud-session.json</code>.
        </p>
      </form>
      <FirebaseConfigForm cloud={cloud} />
    </div>
  );
}
