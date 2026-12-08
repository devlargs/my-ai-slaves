import { Copy, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";

interface SignInLinkProps {
  url: string;
  /** The code entry, when the CLI accepts a pasted code. */
  children?: ReactNode;
}

/** No page opened? The sign-in page's link, to open or copy. */
export function SignInLink({ url, children }: SignInLinkProps) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-rule bg-paper-2 p-3">
      <p className="text-xs text-muted-foreground">No page opened? Open it yourself:</p>
      <div className="flex flex-wrap gap-2">
        <a
          href={url}
          target="_blank"
          rel="noreferrer noopener"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <ExternalLink className="size-4" /> Open sign-in page
        </a>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            void navigator.clipboard?.writeText(url);
          }}
        >
          <Copy className="size-4" /> Copy link
        </Button>
      </div>

      {children}
    </div>
  );
}
