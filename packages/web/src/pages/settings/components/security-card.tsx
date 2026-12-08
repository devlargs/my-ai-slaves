import { ChevronRightIcon } from "lucide-react";
import { ProviderLabel } from "@/components/status";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useSecurityCard } from "../hooks/use-security-card";
import { PLATFORM_TOGGLES } from "../settings.types";
import { VisibilityColumn } from "./visibility-column";
import { VisibilityRow } from "./visibility-row";

/** Hide repos and subscriptions (collapsed whenever the page opens). */
export function SecurityCard() {
  const { open, toggle, data, error, setShown } = useSecurityCard();

  return (
    <Card>
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className={cn("flex min-h-12 w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left", open && "border-b border-rule")}
      >
        <ChevronRightIcon className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-90")} />
        <CardTitle>Security</CardTitle>
      </button>
      {open && (
        <CardContent className="flex flex-col gap-4">
          <p className="text-xs text-muted-foreground">
            Untick a repo or a subscription to hide it everywhere in the app. A hidden subscription stays logged in and is
            skipped by every account chain. A hidden repo's queued tasks wait until it is shown again. A repo that only
            belongs on one computer can be hidden on Mac or on Windows only.
          </p>
          {error && <p className="text-xs text-danger-ink">{error}</p>}
          {!data ? (
            !error && <p className="text-[13px] text-muted-foreground">Loading…</p>
          ) : (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <VisibilityColumn title="Repos" empty="No repos yet.">
                {data.repos.map((r) => (
                  <div key={r.id} className="flex min-w-0 flex-col">
                    <VisibilityRow
                      shown={!r.hidden}
                      struck={r.hiddenHere}
                      onChange={(shown) => void setShown("repo", r.id, shown)}
                      name={r.name}
                    >
                      {r.host && <span className="font-mono text-[11px] text-muted-foreground">{r.host}</span>}
                    </VisibilityRow>
                    <div className="-mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pr-3 pb-2 pl-8 text-[11px] text-muted-foreground">
                      {PLATFORM_TOGGLES.map(([platform, label]) => (
                        <label key={platform} className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
                          <input
                            type="checkbox"
                            className="accent-signal"
                            checked={r.hiddenOn.includes(platform)}
                            onChange={(e) => void setShown("repo", r.id, !e.target.checked, platform)}
                          />
                          Hide on {label}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </VisibilityColumn>
              <VisibilityColumn title="Subscriptions" empty="No subscriptions yet.">
                {data.accounts.map((a) => (
                  <VisibilityRow key={a.id} shown={!a.hidden} onChange={(shown) => void setShown("account", a.id, shown)} name={a.id}>
                    <ProviderLabel provider={a.provider} />
                    {a.host && <span className="font-mono text-[11px] text-muted-foreground">{a.host}</span>}
                  </VisibilityRow>
                ))}
              </VisibilityColumn>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
