import { CheckIcon, CopyIcon } from "lucide-react";
import { type ComponentProps, createContext, memo, useContext, useEffect, useRef, useState } from "react";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";
import { ErrorBoundary } from "@/components/error-boundary";
import { cellHeadings } from "@/components/markdown-table.utils";
import { tooComplexForMarkdown } from "@/lib/markdown-limits";
import { separateListsFromParagraphs } from "@/lib/markdown-lists";
import { cn, copyToClipboard } from "@/lib/utils";
import { Linkified } from "@/components/linkified";

/*
 * The agent's replies are markdown (headings, tables, lists, code). Rendered here with the app's
 * tokens. Raw HTML in the text is not rendered (react-markdown escapes it), and images are shown as
 * "[image: alt]" so the page never loads a remote picture. Text too long or too deeply nested to
 * parse safely is shown plain, and a parse/render error falls back to the plain text too, so one bad
 * message never takes the task view down.
 */
/** The column heading of each body cell of the table it sits in (see `cellHeadings`). */
const TableHeadings = createContext<Map<object, string>>(new Map());

const components: Components = {
  h1: ({ node: _, ...p }) => <h3 className="mt-4 mb-1.5 text-[15px] font-semibold text-ink first:mt-0" {...p} />,
  h2: ({ node: _, ...p }) => <h3 className="mt-4 mb-1.5 text-sm font-semibold text-ink first:mt-0" {...p} />,
  h3: ({ node: _, ...p }) => <h4 className="mt-3 mb-1 text-[13px] font-semibold text-ink first:mt-0" {...p} />,
  h4: ({ node: _, ...p }) => <h5 className="mt-3 mb-1 text-[13px] font-semibold text-ink-2 first:mt-0" {...p} />,
  p: ({ node: _, ...p }) => <p className="my-1.5 first:mt-0 last:mb-0" {...p} />,
  ul: ({ node: _, ...p }) => <ul className="my-1.5 list-disc space-y-1 pl-5 marker:text-muted-foreground" {...p} />,
  ol: ({ node: _, ...p }) => <ol className="my-1.5 list-decimal space-y-1 pl-5 marker:text-muted-foreground" {...p} />,
  li: ({ node: _, ...p }) => <li className="pl-0.5 [&>input]:mr-1.5" {...p} />,
  a: ({ node: _, ...p }) => (
    <a className="text-signal-ink underline underline-offset-2 hover:no-underline" target="_blank" rel="noreferrer" {...p} />
  ),
  strong: ({ node: _, ...p }) => <strong className="font-semibold text-ink" {...p} />,
  blockquote: ({ node: _, ...p }) => (
    <blockquote className="my-2 border-l-2 border-rule-strong pl-3 text-ink-2" {...p} />
  ),
  img: ({ alt }) => <span className="text-muted-foreground">{alt ? `[image: ${alt}]` : "[image]"}</span>,
  hr: () => <hr className="my-3 border-rule" />,
  code: ({ node: _, className, ...p }) => (
    <code
      className={cn(
        "rounded bg-paper-2 px-1 py-px font-mono text-[11.5px] text-ink-2 wrap-break-word",
        // Inside a fenced block the <pre> carries the background.
        "in-[pre]:bg-transparent in-[pre]:p-0",
        className,
      )}
      {...p}
    />
  ),
  pre: ({ node: _, ...p }) => <CodeBlock {...p} />,
  // Below md a table stacks: each row is a block and each cell shows its column heading above its value.
  table: ({ node, ...p }) => (
    <TableHeadings.Provider value={node ? cellHeadings(node) : new Map()}>
      <div className="scroll-quiet my-2 overflow-x-auto rounded-md border border-rule">
        <table className="w-full border-collapse text-left text-[12.5px] max-md:block" {...p} />
      </div>
    </TableHeadings.Provider>
  ),
  thead: ({ node: _, ...p }) => <thead className="bg-paper-2 max-md:hidden" {...p} />,
  tbody: ({ node: _, ...p }) => <tbody className="max-md:block" {...p} />,
  tr: ({ node: _, ...p }) => (
    <tr className="max-md:block max-md:border-t max-md:border-rule max-md:px-2.5 max-md:py-1.5 max-md:first:border-t-0" {...p} />
  ),
  th: ({ node: _, ...p }) => <th className="border-b border-rule px-2.5 py-1.5 font-semibold text-ink" {...p} />,
  td: TableCell,
};

function TableCell({ node, children, ...p }: ComponentProps<"td"> & ExtraProps) {
  const headings = useContext(TableHeadings);
  const heading = node ? headings.get(node) : undefined;
  return (
    <td
      className="align-top text-ink-2 wrap-break-word max-md:block max-md:px-0 max-md:py-0.5 md:border-t md:border-rule md:px-2.5 md:py-1.5"
      {...p}
    >
      {heading && <span className="label-mono block text-[10px] text-muted-foreground md:hidden">{heading}</span>}
      {children}
    </td>
  );
}

// Memoized: parsing is the expensive part, and the same text is often rendered again unchanged.
export const Markdown = memo(function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("min-w-0 text-[13px] leading-relaxed text-ink wrap-break-word", className)}>
      {tooComplexForMarkdown(children) ? (
        <PlainText text={children} />
      ) : (
        <ErrorBoundary resetKey={children} fallback={() => <PlainText text={children} />}>
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
            {separateListsFromParagraphs(children)}
          </ReactMarkdown>
        </ErrorBoundary>
      )}
    </div>
  );
});

function PlainText({ text }: { text: string }) {
  return <pre className="font-sans whitespace-pre-wrap wrap-break-word">
      <Linkified text={text} />
    </pre>;
}

/**
 * A fenced code block with a copy button in its top-right corner (copies the block's text as shown).
 * Long lines wrap instead of running past the edge: an overlay scrollbar (macOS) stays hidden until
 * you scroll, so a clipped line looked cut off.
 */
function CodeBlock(props: ComponentProps<"pre">) {
  const ref = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="group/code relative my-2">
      <pre
        ref={ref}
        className="scroll-quiet overflow-x-auto rounded-md border border-rule bg-paper-2 py-2.5 pr-10 pl-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]"
        {...props}
      />
      <button
        type="button"
        title={copied ? "Copied" : "Copy"}
        aria-label={copied ? "Copied" : "Copy code"}
        className="absolute top-1.5 right-1.5 flex size-6 cursor-pointer items-center justify-center rounded border border-rule bg-surface text-muted-foreground opacity-0 transition-opacity group-hover/code:opacity-100 hover:text-ink focus-visible:opacity-100 max-lg:opacity-100"
        onClick={() => {
          const text = (ref.current?.textContent ?? "").replace(/\n$/, "");
          void copyToClipboard(text).then((ok) => ok && setCopied(true));
        }}
      >
        {copied ? <CheckIcon className="size-3.5 text-success-ink" /> : <CopyIcon className="size-3.5" />}
      </button>
    </div>
  );
}
