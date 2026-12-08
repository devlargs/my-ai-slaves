import { CheckIcon } from "lucide-react";
import { Linkified } from "@/components/linkified";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { PreviewRequest } from "./composer.types";
import { previewLayers } from "./composer.utils";
import { usePromptPreview } from "./use-prompt-preview";

type PromptPreviewProps = PreviewRequest;

/** "Exactly what will be sent": the assembled prompt and which layers it has. */
export function PromptPreview(props: PromptPreviewProps) {
  const { result, error } = usePromptPreview(props);

  return (
    <div className="overflow-hidden rounded-lg border border-rule bg-surface">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-rule px-2.5 py-1.5">
        <span className="label-mono">Exactly what will be sent</span>
        <span className="ml-auto flex flex-wrap gap-1">
          {result &&
            previewLayers(result.layers).map((l) => (
              <Badge
                key={l.name}
                variant={l.included ? "default" : "outline"}
                className={cn(!l.included && "line-through decoration-muted-foreground/60")}
                title={l.included ? "Included" : "Blank, skipped"}
              >
                {l.included && <CheckIcon className="size-3" />}
                {l.name}
              </Badge>
            ))}
        </span>
      </div>
      <pre className="scroll-quiet max-h-56 overflow-auto bg-paper-2/50 px-3 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-ink-2">
        {error ? <span className="text-danger-ink">{error}</span> : result ? <Linkified text={result.prompt} /> : "Type a message to preview."}
      </pre>
    </div>
  );
}
