import { Button } from '@recruit/ui';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm font-medium tracking-wide text-primary uppercase">
        TalentBridge · Internal
      </p>
      <h1 className="text-4xl font-semibold tracking-tight text-balance">Recruitment workspace</h1>
      <p className="max-w-prose text-lg text-pretty text-muted-foreground">
        Jobs, pipelines, AI screening and QC for the recruitment team, plus the admin back-office.
      </p>
      <div>
        <Button size="lg" disabled>
          Sign in
        </Button>
      </div>
    </main>
  );
}
