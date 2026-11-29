import { Showcase } from '@recruit/auth-ui';

/**
 * Illustrative product UI for the sign-in screen: a submitted profile as a client sees it,
 * contact masked until interview (PRD §3.3). Sample data, decorative only.
 */
export function ClientShowcase() {
  return (
    <Showcase
      eyebrow="Client portal"
      headline="Five strong profiles, not fifty CVs."
      description="Every profile arrives screened, summarised and checked by our QC team, so your hiring managers decide faster."
    >
      <div className="grid max-w-[460px] gap-3">
        <div className="rounded-xl bg-white p-5 shadow-pop">
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">
              RS
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-foreground">Riya S.</p>
              <p className="text-sm text-muted-foreground">
                Java Developer · 4.2 yrs · Notice 30 days
              </p>
            </div>
            <div className="text-right">
              <p className="text-xl font-semibold text-foreground tabular-nums">86</p>
              <p className="text-xs text-muted-foreground">Fit score</p>
            </div>
          </div>
          <p className="mt-4 text-sm leading-relaxed text-foreground">
            Built payment microservices on Spring Boot and Kafka for a fintech with 2M users. Strong
            on system design; expects ₹22 LPA.
          </p>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {['Java 17', 'Spring Boot', 'Kafka', 'AWS'].map((skill) => (
              <span
                key={skill}
                className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
              >
                {skill}
              </span>
            ))}
          </div>
          <div className="mt-5 flex items-center gap-2 border-t pt-4">
            <span className="flex h-9 flex-1 items-center justify-center rounded-md bg-primary text-sm font-semibold text-white">
              Shortlist
            </span>
            <span className="flex h-9 flex-1 items-center justify-center rounded-md border border-input text-sm font-semibold text-foreground">
              Not a fit
            </span>
          </div>
        </div>
        <p className="flex items-center gap-2 text-sm text-[#cfe7e2]">
          <span className="size-1.5 rounded-full bg-accent" />
          Contact details are shared once you schedule an interview.
        </p>
      </div>
    </Showcase>
  );
}
