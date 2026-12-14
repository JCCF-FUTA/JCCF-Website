import { Reveal } from '@/components/motion/Reveal';
import { PageHero } from '@/components/ui/PageHero';
import { Icon } from '@/components/ui/Icon';

export type LegalSection = { id: string; title: string; body: React.ReactNode };

/**
 * The Privacy Policy and Terms of Use (DESIGN §C30 prose). One reading column, an "In summary" box first,
 * a contents list beside it on wide screens, and every heading linkable (#id). Prints as plain black on
 * white (app/globals.css, @media print): the contents list and the link icons are left out.
 */
export function LegalPage({ title, crumb, updated, summary, sections }: { title: string; crumb: string; updated: string; summary: React.ReactNode[]; sections: LegalSection[] }) {
  return (
    <>
      <PageHero compact crumb={crumb} title={title} intro={<p>Last updated: <time>{updated}</time></p>} />

      <div className="container-page section grid gap-10 expanded:grid-cols-12 expanded:gap-16">
        <nav aria-labelledby="contents-title" className="hidden print:hidden expanded:col-span-4 expanded:block">
          <div className="sticky top-[calc(var(--header-h)+2rem)]">
            <h2 id="contents-title" className="mb-3 text-label-md font-semibold uppercase text-on-surface-variant">On this page</h2>
            <ol className="flex flex-col border-l border-outline-variant">
              {sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="-ml-px flex min-h-10 items-center border-l-2 border-transparent pl-4 text-body-md text-on-surface-variant transition-colors hover:border-primary hover:text-on-surface">{s.title}</a>
                </li>
              ))}
            </ol>
          </div>
        </nav>

        <article className="min-w-0 expanded:col-span-8">
          <Reveal as="section" aria-labelledby="summary-title" className="max-w-(--container-prose) rounded-xl bg-surface-container-low p-6">
            <h2 id="summary-title" className="text-title-lg font-semibold">In summary</h2>
            <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-body-lg">
              {summary.map((s, i) => <li key={i}>{s}</li>)}
            </ul>
          </Reveal>

          <div className="prose-jccf mt-4">
            {sections.map((s) => (
              <section key={s.id} aria-labelledby={`${s.id}-title`}>
                <h2 id={s.id} className="group flex scroll-mt-[calc(var(--header-h)+1.5rem)] items-baseline gap-2 text-balance">
                  <span id={`${s.id}-title`}>{s.title}</span>
                  <a href={`#${s.id}`} aria-label={`Link to “${s.title}”`} className="inline-flex size-8 shrink-0 items-center justify-center self-center rounded-full !text-on-surface-variant !no-underline opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 print:hidden">
                    <Icon name="link" size={20} />
                  </a>
                </h2>
                {s.body}
              </section>
            ))}
          </div>
        </article>
      </div>
    </>
  );
}
