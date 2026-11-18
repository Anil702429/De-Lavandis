import type { MetadataRoute } from "next";
import { brand } from "@/lib/content";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: brand.name,
    short_name: brand.name,
    description: "Book hair, skin, lash and spa treatments in Gaidakot.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    theme_color: "#f3ede5",
    background_color: "#f3ede5",
    icons: [
      { src: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
