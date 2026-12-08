import { Linkified } from "@/components/linkified";
import { CodeForm } from "@/components/login-dialog/code-form";
import { closeLabel, codeRejected, endedText } from "@/components/login-dialog/login-dialog.utils";
import { SignInLink } from "@/components/login-dialog/sign-in-link";
import { Step } from "@/components/login-dialog/step";
import { useLoginFlow } from "@/components/login-dialog/use-login-flow";
import { Button } from "@/components/ui/button";

interface LoginFlowProps {
  accountId: string;
  onClose: () => void;
}

export function LoginFlow({ accountId, onClose }: LoginFlowProps) {
  const flow = useLoginFlow(accountId);
  const { login, status } = flow;

  return (
    <div className="flex flex-col gap-4">
      {status === "starting" && <Step icon="spin" text="Opening the sign-in page in your browser…" />}

      {status === "open-url" && (
        <>
          <Step icon="spin" text="Sign in on the page that opened in your browser. This finishes by itself." />
          {codeRejected(login?.message) && <p className="text-xs text-danger-ink">{login?.message}</p>}

          {login?.url && (
            <SignInLink url={login.url}>
              {login.acceptsCode &&
                (flow.showCode ? (
                  <CodeForm
                    code={flow.code}
                    onCodeChange={flow.setCode}
                    submitting={flow.submitting}
                    onSubmit={(e) => void flow.submitCode(e)}
                  />
                ) : (
                  <button
                    type="button"
                    className="self-start text-xs text-muted-foreground underline underline-offset-2"
                    onClick={flow.openCode}
                  >
                    The page showed a code instead? Paste it here
                  </button>
                ))}
            </SignInLink>
          )}
        </>
      )}

      {status === "verifying" && <Step icon="spin" text={login?.message ?? "Checking the login…"} />}
      {status === "success" && <Step icon="ok" text={login?.message ?? "Logged in."} />}
      {(status === "failed" || status === "cancelled") && (
        <Step icon="fail" text={endedText(login, flow.startError, status)} />
      )}

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="text-xs text-muted-foreground underline-offset-2 hover:underline"
          onClick={flow.toggleDetails}
        >
          {flow.showDetails ? "Hide details" : "Show details"}
        </button>
        <div className="flex gap-2">
          {(status === "failed" || status === "cancelled") && (
            <Button variant="outline" onClick={flow.retry}>
              Try again
            </Button>
          )}
          <Button variant={status === "success" ? "default" : "outline"} onClick={onClose}>
            {closeLabel(status)}
          </Button>
        </div>
      </div>

      {flow.showDetails && (
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-rule bg-paper-2 px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
          {login?.output ? <Linkified text={login.output} /> : "No output yet."}
        </pre>
      )}
    </div>
  );
}
