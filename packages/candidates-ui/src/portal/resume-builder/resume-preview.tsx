import { formatResumeMonth, type ResumeContent, type ResumeTemplate } from '@recruit/contracts';
import { cn } from '@recruit/ui';

const range = (start: string, end: string, current: boolean) => {
  const from = formatResumeMonth(start);
  const to = current ? 'Present' : formatResumeMonth(end);
  return [from, to].filter(Boolean).join(' – ');
};

/**
 * The resume as it prints: an A4-proportioned page in one of three templates. Text stays black
 * on white for print; the accent is a single restrained line colour.
 */
export function ResumePreview({
  content: c,
  template,
}: {
  content: ResumeContent;
  template: ResumeTemplate;
}) {
  const contact = [c.email, c.phone, c.location, ...c.links].filter(Boolean);
  const modern = template === 'modern';
  const compact = template === 'compact';
  const heading = cn(
    'mb-1.5 font-semibold tracking-wide uppercase',
    compact ? 'text-[10px]' : 'text-[11px]',
    modern ? 'text-[#1f4e79]' : 'text-neutral-900',
  );
  const section = cn('break-inside-avoid', compact ? 'mt-3' : 'mt-5');
  return (
    <article
      id="resume-print"
      className={cn(
        'mx-auto aspect-[1/1.414] w-full max-w-[794px] overflow-hidden bg-white text-neutral-900 shadow-pop print:aspect-auto print:max-w-none print:shadow-none',
        compact ? 'p-8 text-[11px] leading-snug' : 'p-10 text-[12px] leading-relaxed',
        template === 'classic' && 'font-serif',
      )}
      aria-label="Resume preview"
    >
      <header
        className={cn(
          modern ? 'border-l-4 border-[#1f4e79] pl-4' : 'text-center',
          template === 'classic' && 'border-b border-neutral-300 pb-3',
        )}
      >
        <h1 className={cn('font-semibold text-neutral-950', compact ? 'text-xl' : 'text-2xl')}>
          {c.fullName || 'Your name'}
        </h1>
        {c.headline ? <p className="text-neutral-700">{c.headline}</p> : null}
        {contact.length > 0 ? (
          <p className="mt-1 text-[11px] text-neutral-600">{contact.join(' · ')}</p>
        ) : null}
      </header>

      {c.summary ? (
        <section className={section}>
          <h2 className={heading}>Summary</h2>
          <p className="whitespace-pre-line">{c.summary}</p>
        </section>
      ) : null}

      {c.experience.length > 0 ? (
        <section className={section}>
          <h2 className={heading}>Experience</h2>
          <div className={cn('grid', compact ? 'gap-2' : 'gap-3')}>
            {c.experience.map((e, i) => (
              <div key={i} className="break-inside-avoid">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="font-semibold">
                    {e.title}
                    {e.company ? <span className="font-normal"> · {e.company}</span> : null}
                    {e.location ? (
                      <span className="font-normal text-neutral-600"> · {e.location}</span>
                    ) : null}
                  </p>
                  <p className="text-[11px] text-neutral-600">{range(e.start, e.end, e.current)}</p>
                </div>
                {e.bullets.filter(Boolean).length > 0 ? (
                  <ul className="mt-0.5 ml-4 list-disc">
                    {e.bullets.filter(Boolean).map((b, j) => (
                      <li key={j}>{b}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className={cn(compact && 'grid grid-cols-2 gap-6')}>
        {c.education.length > 0 ? (
          <section className={section}>
            <h2 className={heading}>Education</h2>
            <div className="grid gap-1.5">
              {c.education.map((e, i) => (
                <div key={i} className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p>
                    <span className="font-semibold">{e.degree}</span>
                    {e.institution ? `, ${e.institution}` : ''}
                    {e.detail ? <span className="text-neutral-600"> · {e.detail}</span> : null}
                  </p>
                  {e.year ? <p className="text-[11px] text-neutral-600">{e.year}</p> : null}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {c.skills.length > 0 ? (
          <section className={section}>
            <h2 className={heading}>Skills</h2>
            <p>{c.skills.join(' · ')}</p>
          </section>
        ) : null}
      </div>
    </article>
  );
}
