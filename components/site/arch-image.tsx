import Image from "next/image";
import type { SiteImage } from "@/lib/content";
import { cn } from "@/lib/utils";

/** A photo framed in the salon-mirror arch, the brand's one recurring shape. */
export function ArchImage({
  image,
  sizes,
  priority,
  className,
  style,
  reveal,
}: {
  image: SiteImage;
  sizes: string;
  priority?: boolean;
  className?: string;
  style?: React.CSSProperties;
  /** Reveal on scroll instead of at load. */
  reveal?: boolean;
}) {
  return (
    <div
      className={cn("arch relative aspect-[4/5] bg-sand", className)}
      style={style}
      data-reveal={reveal ? "image" : undefined}
    >
      <Image
        src={image.src}
        alt={image.alt}
        fill
        priority={priority}
        sizes={sizes}
        className="object-cover"
      />
    </div>
  );
}
