import { Linkified } from "@/components/linkified";
import { Button } from "@/components/ui/button";

interface PageErrorProps {
  error: Error;
  onRetry: () => void;
}

export function PageError({ error, onRetry }: PageErrorProps) {
  return (
    <div role="alert" className="mx-auto flex max-w-lg flex-col items-start gap-3 px-6 py-16">
      <h2 className="text-[15px] font-semibold text-ink">This page couldn't be shown</h2>
      <p className="text-[13px] text-ink-2">
        Something on it failed to draw. You can try again, or open another page from the sidebar.
      </p>
      <pre className="scroll-quiet max-h-40 w-full overflow-auto rounded-md border border-rule bg-paper-2 px-3 py-2 font-mono text-[11.5px] text-ink-2 whitespace-pre-wrap">
        <Linkified text={error.message || String(error)} />
      </pre>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
