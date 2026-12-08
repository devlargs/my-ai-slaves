import { ChevronLeftIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ViewerImage } from "./attachments.types";
import { formatBytes, stepIndex } from "./attachments.utils";

type ImageViewerProps = {
  images: ViewerImage[];
  /** -1 = closed. */
  index: number;
  onIndex: (index: number) => void;
};

/**
 * Full-size view of an attached image, inside the app (a new tab would leave the desktop app).
 * ← / → step through the other images of the same message; Esc or a click outside closes it.
 */
export function ImageViewer({ images, index, onIndex }: ImageViewerProps) {
  const image = images[index];
  const many = images.length > 1;
  const step = (by: number) => onIndex(stepIndex(index, by, images.length));
  return (
    <DialogPrimitive.Root open={Boolean(image)} onOpenChange={(open) => !open && onIndex(-1)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onKeyDown={(e) => {
            if (!many) return;
            if (e.key === "ArrowRight") step(1);
            else if (e.key === "ArrowLeft") step(-1);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onIndex(-1);
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 p-6 outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          {image && (
            <>
              <img
                src={image.src}
                alt={image.name}
                className="max-h-[calc(100vh-7rem)] max-w-full rounded-md object-contain shadow-float"
              />
              <div className="flex max-w-full items-center gap-2 text-xs text-white/80">
                <DialogPrimitive.Title className="truncate font-medium text-white">{image.name}</DialogPrimitive.Title>
                <span className="num shrink-0">{formatBytes(image.size)}</span>
                {many && (
                  <span className="num shrink-0">
                    · {index + 1} / {images.length}
                  </span>
                )}
              </div>
              {many && (
                <>
                  <button
                    type="button"
                    aria-label="Previous image"
                    onClick={() => step(-1)}
                    className="absolute top-1/2 left-4 flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
                  >
                    <ChevronLeftIcon className="size-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next image"
                    onClick={() => step(1)}
                    className="absolute top-1/2 right-4 flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
                  >
                    <ChevronRightIcon className="size-5" />
                  </button>
                </>
              )}
              <DialogPrimitive.Close className="absolute top-4 right-4 flex size-9 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-(--color-focus)">
                <XIcon className="size-4" />
                <span className="sr-only">Close</span>
              </DialogPrimitive.Close>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
