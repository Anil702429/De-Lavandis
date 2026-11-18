// Fixed brand facts and page content. Editable salon details (name, tagline, phone,
// hours, booking rules) live in the `settings` table instead: see lib/settings.ts.

export const brand = {
  name: "De Lavandis",
  descriptor: "Unisex Beauty Salon & Spa",
  addressLines: ["Naharchowk, Bypass Road", "Gaidakot, Nepal"],
  addressOneLine: "Naharchowk, Bypass Rd, Gaidakot, Nepal",
  mapsUrl:
    "https://www.google.com/maps/search/?api=1&query=De+Lavandis+Naharchowk+Bypass+Rd+Gaidakot+Nepal",
  mapsEmbedUrl:
    "https://www.google.com/maps?q=De+Lavandis+Naharchowk+Bypass+Rd+Gaidakot+Nepal&output=embed",
  // As shown on the salon's Google Maps listing in November 2026. Update when it changes.
  rating: { value: "4.7", count: 171, source: "Google" },
} as const;

export function unsplash(id: string, width = 1600, height?: number) {
  const size = height ? `&h=${height}&fit=crop` : "";
  return `https://images.unsplash.com/photo-${id}?auto=format&q=80&w=${width}${size}`;
}

export type SiteImage = { src: string; alt: string; width: number; height: number };

// Demonstration photography from Unsplash. None of it shows De Lavandis or its work,
// and the site says so wherever it appears. Replace with the salon's own photos.
export const DEMO_IMAGERY_NOTE =
  "Demonstration photography from Unsplash. It will be replaced with De Lavandis' own work.";

export const images = {
  hero: {
    src: unsplash("1560869713-7d0a29430803", 1400),
    alt: "A stylist curling a client's long hair",
    width: 1400,
    height: 1750,
  },
  stillLife: {
    src: unsplash("1540555700478-4be289fbecef", 1400),
    alt: "Folded towels and a bottle of body oil on a stone surface",
    width: 1400,
    height: 1050,
  },
  ritual: {
    src: unsplash("1600334129128-685c5582fd35", 1600),
    alt: "A hot stone massage, with orchids beside the treatment bed",
    width: 1600,
    height: 1067,
  },
  hair: {
    src: unsplash("1562322140-8baeececf3df", 1000),
    alt: "A stylist blow-drying a client's hair",
    width: 1000,
    height: 1250,
  },
  skin: {
    src: unsplash("1570172619644-dfd03ed5d881", 1000),
    alt: "A facial mask being brushed onto a client's skin",
    width: 1000,
    height: 1250,
  },
} satisfies Record<string, SiteImage>;

export const galleryImages: SiteImage[] = [
  { src: unsplash("1633681926022-84c23e8cb2d6", 1200), alt: "A bright salon interior with styling chairs", width: 1200, height: 1500 },
  { src: unsplash("1562322140-8baeececf3df", 1200), alt: "A stylist blow-drying a client's hair", width: 1200, height: 1500 },
  { src: unsplash("1570172619644-dfd03ed5d881", 1200), alt: "A facial mask being brushed onto a client's skin", width: 1200, height: 900 },
  { src: unsplash("1604654894610-df63bc536371", 1200), alt: "Glossy black and tortoiseshell nail art", width: 1200, height: 1200 },
  { src: unsplash("1595476108010-b4d1f102b1b1", 1200), alt: "A stylist washing a client's hair at a basin", width: 1200, height: 1500 },
  { src: unsplash("1600334129128-685c5582fd35", 1200), alt: "A hot stone massage with orchids", width: 1200, height: 800 },
  { src: unsplash("1457972729786-0411a3b2b626", 1200), alt: "A manicurist painting a client's nails", width: 1200, height: 1500 },
  { src: unsplash("1540555700478-4be289fbecef", 1200), alt: "Folded towels and body oil", width: 1200, height: 900 },
  { src: unsplash("1616394584738-fc6e612e71b9", 1200), alt: "A client relaxing during a facial treatment", width: 1200, height: 1500 },
];

// Supplied by the owner earlier in this project. Confirm each is a real, consented
// customer review before launch, or replace them with reviews from Google.
export const testimonials = [
  { quote: "Best service in Gaidakot. Clean, professional, affordable.", name: "Suman K." },
  { quote: "I've been coming here for 2 years. Never disappointed.", name: "Anita S." },
  { quote: "700 lashes is better than 500. And staff is also changed.", name: "Ritu T." },
];
