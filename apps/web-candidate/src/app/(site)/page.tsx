import { Badge, Button } from '@recruit/ui';
import { BellRing, ListChecks, ShieldCheck } from 'lucide-react';
import Link from 'next/link';

const POINTS = [
  {
    icon: ListChecks,
    title: 'Know where you stand',
    body: 'Every application shows its stage, from screening to interview.',
  },
  {
    icon: BellRing,
    title: 'Hear back faster',
    body: 'Recruiters review your profile and tell you what happens next.',
  },
  {
    icon: ShieldCheck,
    title: 'Your data, your call',
    body: 'Employers see your profile only after you agree to share it.',
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <section className="grid gap-6 py-16 sm:py-24 lg:max-w-3xl">
        <Badge tone="accent" className="justify-self-start">
          Job board opening soon
        </Badge>
        <h1 className="font-display text-[2.5rem] leading-[1.05] font-medium tracking-[-0.02em] text-balance sm:text-6xl">
          Jobs that fit you, and a clear answer every time.
        </h1>
        <p className="max-w-xl text-lg text-pretty text-muted-foreground">
          TalentBridge recruiters hire for leading employers across India. Create your profile once,
          apply in minutes and track every application.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href="/login">Create your profile</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/login">Sign in</Link>
          </Button>
        </div>
      </section>
      <section aria-label="Why TalentBridge" className="grid gap-4 border-t py-12 sm:grid-cols-3">
        {POINTS.map(({ icon: Icon, title, body }) => (
          <div key={title} className="grid gap-2">
            <Icon className="size-5 text-primary" aria-hidden />
            <h2 className="font-semibold">{title}</h2>
            <p className="text-sm text-muted-foreground">{body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
