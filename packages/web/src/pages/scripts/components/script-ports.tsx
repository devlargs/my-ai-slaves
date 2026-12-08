import type { RunningScript } from "@my-ai-slaves/shared";
import { ExternalLinkIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface ScriptPortsProps {
  script: RunningScript;
}

/** The ports it listens on: links to http://localhost:<port> for a script on this computer. */
export function ScriptPorts({ script: s }: ScriptPortsProps) {
  if (s.ports === null) {
    return (
      <span className="text-[11.5px] text-muted-foreground" title="The ports couldn't be read">
        port unknown
      </span>
    );
  }
  if (s.ports.length === 0) return <span className="text-[11.5px] text-muted-foreground">no port</span>;
  return (
    <>
      {s.ports.map((port) =>
        s.host ? (
          <Badge key={port} variant="outline" className="num shrink-0 font-mono" title={`Port ${port} on ${s.host}`}>
            :{port}
          </Badge>
        ) : (
          <a
            key={port}
            href={`http://localhost:${port}`}
            target="_blank"
            rel="noreferrer"
            title={`Open http://localhost:${port}`}
            className="num inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-rule px-2 font-mono text-[11px] text-ink-2 hover:border-signal hover:text-signal-ink"
          >
            :{port} <ExternalLinkIcon className="size-3" />
          </a>
        ),
      )}
    </>
  );
}
