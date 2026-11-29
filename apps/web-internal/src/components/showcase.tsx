import { Showcase } from '@recruit/auth-ui';

const STAGES = [
  { label: 'Sourced', count: 48 },
  { label: 'Screened', count: 21 },
  { label: 'QC', count: 9 },
  { label: 'Submitted', count: 6 },
  { label: 'Interview', count: 3 },
];

/**
 * Illustrative product UI for the sign-in screen: one requisition's pipeline as a recruiter sees
 * it. Sample data, decorative only.
 */
export function InternalShowcase() {
  const max = STAGES[0]?.count ?? 1;
  return (
    <Showcase
      eyebrow="Recruitment workspace"
      headline="Every requisition, every candidate, one calm place to work."
      description="Requisitions, sourcing, AI screening, QC and client submissions for the TalentBridge recruitment team."
    >
      <div className="grid max-w-[460px] gap-3">
        <div className="rounded-xl bg-white p-5 shadow-pop">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[15px] font-semibold text-foreground">Senior Java Developer</p>
              <p className="text-sm text-muted-foreground">
                Acme Technologies · Bengaluru · 3 openings
              </p>
            </div>
            <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary-soft-foreground">
              Live
            </span>
          </div>
          <div className="mt-5 grid gap-2.5">
            {STAGES.map((stage) => (
              <div
                key={stage.label}
                className="grid grid-cols-[76px_1fr_28px] items-center gap-3 text-sm"
              >
                <span className="text-muted-foreground">{stage.label}</span>
                <span className="h-2 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{ width: `${Math.max((stage.count / max) * 100, 6)}%` }}
                  />
                </span>
                <span className="text-right font-semibold tabular-nums text-foreground">
                  {stage.count}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 self-end rounded-xl bg-white/95 px-4 py-3 shadow-pop">
          <span className="size-2 rounded-full bg-accent" />
          <p className="text-sm text-foreground">
            <span className="font-semibold">Client decision due</span>{' '}
            <span className="text-muted-foreground">in 6 hours for 2 profiles</span>
          </p>
        </div>
      </div>
    </Showcase>
  );
}
