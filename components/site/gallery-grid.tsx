"use client";

import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import type { SiteImage } from "@/lib/content";

/** Masonry grid; selecting a photo opens it larger in a modal viewer with previous and next. */
export function GalleryGrid({ images }: { images: SiteImage[] }) {
  const viewer = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  // Becomes true on first open and stays true, so the photo is still there while the
  // viewer fades out, and the large version is never downloaded unasked.
  const [hasOpened, setHasOpened] = useState(false);
  const current = images[index];

  const open = (i: number) => {
    setIndex(i);
    setHasOpened(true);
    viewer.current?.showModal();
  };
  const step = (delta: number) => setIndex((i) => (i + delta + images.length) % images.length);

  return (
    <>
      <ul className="columns-1 gap-4 sm:columns-2 lg:columns-3 [&>li]:mb-4">
        {images.map((image, i) => (
          <li key={image.src} data-reveal="image" className="break-inside-avoid overflow-hidden">
            <button
              type="button"
              onClick={() => open(i)}
              className="group relative block w-full overflow-hidden bg-sand"
              aria-label={`View larger: ${image.alt}`}
            >
              <Image
                src={image.src}
                alt={image.alt}
                width={image.width}
                height={image.height}
                sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                className="img-hover h-auto w-full"
              />
              <span aria-hidden="true" className="absolute inset-0 bg-espresso/0 transition-colors duration-500 group-hover:bg-espresso/15" />
              <span
                aria-hidden="true"
                className="absolute right-3 bottom-3 flex size-10 translate-y-2 items-center justify-center bg-warm-white/90 opacity-0 transition-[opacity,transform] duration-500 ease-[var(--ease-soft)] group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100"
              >
                <Expand className="size-4" strokeWidth={1.5} />
              </span>
            </button>
          </li>
        ))}
      </ul>

      <dialog
        ref={viewer}
        aria-label="Photo viewer"
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") step(1);
          if (event.key === "ArrowLeft") step(-1);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) viewer.current?.close();
        }}
        className="motion-dialog m-auto h-dvh max-h-none w-screen max-w-none bg-espresso/95 p-0 text-warm-white backdrop:bg-espresso/60"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between px-4 py-3 sm:px-6">
            <p className="text-sm text-warm-white/70 tabular-nums">
              {index + 1} / {images.length}
            </p>
            <button
              type="button"
              onClick={() => viewer.current?.close()}
              aria-label="Close viewer"
              className="inline-flex size-11 items-center justify-center"
            >
              <X className="size-6" strokeWidth={1.25} aria-hidden="true" />
            </button>
          </div>
          <figure className="relative mx-4 flex-1 sm:mx-20">
            {/* Keyed by photo, so each change fades in rather than snapping. */}
            {hasOpened && <Image key={current.src} src={current.src} alt={current.alt} fill sizes="100vw" className="fade-swap object-contain" />}
            <figcaption className="sr-only">{current.alt}</figcaption>
          </figure>
          <div className="flex items-center justify-center gap-4 py-4">
            <button type="button" onClick={() => step(-1)} aria-label="Previous photo" className="inline-flex size-12 items-center justify-center border border-warm-white/30 transition-[border-color,transform] duration-300 hover:border-warm-white active:scale-95">
              <ChevronLeft className="size-5" strokeWidth={1.25} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => step(1)} aria-label="Next photo" className="inline-flex size-12 items-center justify-center border border-warm-white/30 transition-[border-color,transform] duration-300 hover:border-warm-white active:scale-95">
              <ChevronRight className="size-5" strokeWidth={1.25} aria-hidden="true" />
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
