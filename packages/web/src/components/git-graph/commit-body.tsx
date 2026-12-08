import { Markdown } from "@/components/markdown";

/**
 * A commit's body in the details panel. Bodies are often markdown (Dependabot's update tables, lists, links), so they
 * go through the same safe renderer as the agent's replies, a size smaller to fit the narrow panel.
 */
export function CommitBody({ body }: { body: string }) {
  return <Markdown className="mt-2 text-xs text-ink-2">{body}</Markdown>;
}
