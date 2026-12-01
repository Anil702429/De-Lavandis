import Link from "next/link";
import { PageIntro } from "@/components/site/page-intro";
import { POLICY_VERSION, type LegalSection } from "@/lib/legal";

const updated = new Date(`${POLICY_VERSION}T00:00:00Z`).toLocaleDateString("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** A plain, readable policy page: numbered sections in one measured column. */
export function LegalPage({
  title,
  intro,
  sections,
  other,
}: {
  title: string;
  intro: string;
  sections: LegalSection[];
  other: { href: string; label: string };
}) {
  return (
    <>
      <PageIntro title={title}>{intro}</PageIntro>
      <article className="container-x pb-24 md:pb-32">
        <p className="meta" data-policy-version={POLICY_VERSION}>
          Last updated {updated}
        </p>
        <ol className="mt-10 max-w-[68ch] space-y-12">
          {sections.map((section, i) => (
            <li key={section.heading} className="border-t border-line pt-6">
              <h2 className="title">
                <span className="meta mr-3 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                {section.heading}
              </h2>
              <div className="mt-4 space-y-4 text-ink-muted">
                {section.paragraphs.map((p) => <p key={p}>{p}</p>)}
                {section.list && (
                  <ul className="list-disc space-y-1 pl-5 marker:text-champagne">
                    {section.list.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-14">
          <Link href={other.href} className="link-line font-normal">{other.label}</Link>
        </p>
      </article>
    </>
  );
}
