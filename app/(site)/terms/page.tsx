import type { Metadata } from "next";
import { LegalPage } from "@/components/site/legal-page";
import { termsSections } from "@/lib/legal";
import { getSettings } from "@/lib/public-data";

export const metadata: Metadata = {
  title: "Booking terms",
  description: "How booking, paying, changing and cancelling an appointment at De Lavandis works.",
};

export const revalidate = 300;

export default async function TermsPage() {
  const settings = await getSettings();
  return (
    <LegalPage
      title="Booking terms"
      intro="How booking, paying, changing and cancelling an appointment works."
      sections={termsSections(settings)}
      other={{ href: "/privacy", label: "Read the privacy policy" }}
    />
  );
}
