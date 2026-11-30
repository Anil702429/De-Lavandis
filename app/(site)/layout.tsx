import { MotionController } from "@/components/motion/motion-controller";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { getSettings } from "@/lib/public-data";

export default async function SiteLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const settings = await getSettings();

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:bg-warm-white focus:px-4 focus:py-3"
      >
        Skip to content
      </a>
      <SiteHeader name={settings.salon_name} />
      <main id="main">{children}</main>
      <SiteFooter settings={settings} />
      <MotionController />
    </>
  );
}
