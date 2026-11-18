import type { Metadata } from "next";
import { BookBand } from "@/components/site/book-band";
import { GalleryGrid } from "@/components/site/gallery-grid";
import { PageIntro } from "@/components/site/page-intro";
import { DEMO_IMAGERY_NOTE, galleryImages } from "@/lib/content";

export const metadata: Metadata = {
  title: "Gallery",
  description: "Hair, skin, lash and spa work.",
};

export default function GalleryPage() {
  return (
    <>
      <PageIntro title="Gallery">{DEMO_IMAGERY_NOTE}</PageIntro>
      <div className="container-x pb-24 md:pb-32">
        <GalleryGrid images={galleryImages} />
      </div>
      <BookBand />
    </>
  );
}
