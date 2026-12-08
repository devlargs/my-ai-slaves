import type { ReactElement } from "react";
import { STATE_BADGE, STATE_LABEL } from "@/components/cloud-sync/cloud-sync.types";
import { isSignedIn } from "@/components/cloud-sync/cloud-sync.utils";
import { ChoiceDialog } from "@/components/cloud-sync/components/choice-dialog";
import { SignedIn } from "@/components/cloud-sync/components/signed-in";
import { SignedOut } from "@/components/cloud-sync/components/signed-out";
import { useCloud } from "@/components/cloud-sync/use-cloud";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Account → Cloud sync: your settings on every machine, through your own Firebase project. */
export function CloudSyncCard(): ReactElement {
  const cloud = useCloud();
  if (!cloud) {
    return (
      <Card>
        <CardContent className="text-[13px] text-muted-foreground">Loading cloud sync…</CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <CardTitle>Cloud sync</CardTitle>
          <Badge variant={STATE_BADGE[cloud.state]}>{STATE_LABEL[cloud.state]}</Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <p className="text-xs text-muted-foreground">
          Sign in on each computer and your subscriptions (not their logins), committers, General and Security settings,
          prompts, repos and labels follow you, through your own Firebase project on the free plan. Each{" "}
          {cloud.machineName} keeps its own repo folders and logins. The Desktop app section, the queue and history never
          leave this computer.
        </p>
        {isSignedIn(cloud) ? <SignedIn cloud={cloud} /> : <SignedOut cloud={cloud} />}
      </CardContent>
      <ChoiceDialog cloud={cloud} />
    </Card>
  );
}
