import { Showcase } from '@recruit/auth-ui';

const JOBS = [
  {
    title: 'Java Developer',
    company: 'Acme Technologies',
    place: 'Bengaluru · Hybrid',
    pay: '₹18–24 LPA',
  },
  { title: 'Data Analyst', company: 'Northwind Retail', place: 'Pune · On-site', pay: '₹9–12 LPA' },
];

const STEPS = ['Applied', 'Screened', 'Shared with employer', 'Interview'];

/**
 * Illustrative product UI for candidate sign-in: matched jobs and an application with a clear
 * status. Sample data, decorative only.
 */
export function CandidateShowcase() {
  return (
    <Showcase
      eyebrow="For job seekers"
      headline="Jobs that fit you, and a clear answer every time."
      description="Verified openings from employers across India. One profile, quick applications and a status you can always see."
    >
      <div className="grid max-w-[460px] gap-3">
        {JOBS.map((job) => (
          <div
            key={job.title}
            className="flex items-center gap-4 rounded-xl bg-white p-4 shadow-pop"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-bold text-muted-foreground">
              {job.company[0]}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-foreground">{job.title}</p>
              <p className="truncate text-sm text-muted-foreground">
                {job.company} · {job.place}
              </p>
            </div>
            <span className="text-sm font-semibold whitespace-nowrap text-foreground">
              {job.pay}
            </span>
          </div>
        ))}
        <div className="rounded-xl bg-white p-4 shadow-pop">
          <p className="text-sm font-semibold text-foreground">Your application · Java Developer</p>
          <ol className="mt-3 grid grid-cols-4 gap-1.5">
            {STEPS.map((step, index) => (
              <li key={step} className="grid gap-1.5">
                <span className={`h-1.5 rounded-full ${index < 3 ? 'bg-primary' : 'bg-muted'}`} />
                <span
                  className={`text-[11px] leading-tight ${index === 2 ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}
                >
                  {step}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Showcase>
  );
}
