import { memo } from "react";
import { splitLinks } from "@/lib/links";

/**
 * Plain text with its web links clickable. A link opens in a new tab (the desktop app hands it to
 * the default browser); the rest of the text is shown as is.
 */
export const Linkified = memo(function Linkified({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  const parts = splitLinks(text);
  if (!parts.some((p) => p.href)) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) =>
        p.href ? (
          <a
            // biome-ignore lint/suspicious/noArrayIndexKey: parts of one fixed string
            key={i}
            href={p.href}
            target="_blank"
            rel="noreferrer"
            className="text-signal-ink underline underline-offset-2 hover:no-underline"
            onClick={(e) => e.stopPropagation()}
          >
            {p.text}
          </a>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: parts of one fixed string
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
});
