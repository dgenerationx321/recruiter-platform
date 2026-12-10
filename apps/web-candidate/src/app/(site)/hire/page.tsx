import type { Metadata } from 'next';
import { HireForm } from '../../../components/hire-form';

export const metadata: Metadata = {
  title: 'Hire with us',
  description:
    'Tell us who you need to hire. Our team shortlists screened candidates and handles interviews through to joining.',
};

const STEPS = [
  { title: 'Tell us the roles', body: 'A few lines on who you need, where and how many.' },
  {
    title: 'We call you back',
    body: 'Within one working day, to understand the roles and agree terms.',
  },
  { title: 'Meet a shortlist', body: 'Screened, consented candidates in your own client portal.' },
];

export default function HirePage() {
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_28rem] lg:gap-16 lg:py-16">
      <section className="grid content-start gap-6">
        <p className="text-sm font-semibold tracking-wide text-primary uppercase">For employers</p>
        <h1 className="font-display text-4xl font-medium tracking-[-0.01em] sm:text-5xl">
          Hire the people your teams are waiting for
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">
          We run recruitment end to end: sourcing, screening, interviews and joining, with every
          step visible in your own portal.
        </p>
        <ol className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="grid content-start gap-1 rounded-2xl border bg-card p-4">
              <span className="text-sm font-semibold tabular-nums text-primary">{i + 1}</span>
              <span className="font-medium">{s.title}</span>
              <span className="text-sm text-muted-foreground">{s.body}</span>
            </li>
          ))}
        </ol>
      </section>
      <HireForm />
    </div>
  );
}
