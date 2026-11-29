import { Button } from '@recruit/ui';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm font-medium tracking-wide text-primary uppercase">Client portal</p>
      <h1 className="text-4xl font-semibold tracking-tight text-balance">
        Hiring, without the back-and-forth
      </h1>
      <p className="max-w-prose text-lg text-pretty text-muted-foreground">
        Raise requisitions, review shortlisted profiles and give interview feedback, all in one
        place.
      </p>
      <div>
        <Button size="lg" disabled>
          Sign in
        </Button>
      </div>
    </main>
  );
}
