import type { Metadata } from "next";
import { LegalPage } from "@/components/site/legal-page";
import { privacySections } from "@/lib/legal";
import { getSettings } from "@/lib/public-data";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What De Lavandis keeps when you book, why, and how to ask for it to be changed or deleted.",
};

export const revalidate = 300;

export default async function PrivacyPage() {
  const settings = await getSettings();
  return (
    <LegalPage
      title="Privacy policy"
      intro={`What ${settings.salon_name} keeps when you book, why, and what you can ask us to do with it.`}
      sections={privacySections(settings)}
      other={{ href: "/terms", label: "Read the booking terms" }}
    />
  );
}
