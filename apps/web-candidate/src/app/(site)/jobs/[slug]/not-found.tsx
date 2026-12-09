import { Button } from '@recruit/ui';
import { SearchX } from 'lucide-react';
import Link from 'next/link';

export default function JobNotFound() {
  return (
    <div className="mx-auto grid max-w-xl justify-items-center gap-4 px-4 py-20 text-center sm:px-6">
      <SearchX className="size-7 text-muted-foreground" aria-hidden />
      <h1 className="text-2xl font-semibold tracking-[-0.02em]">This job is no longer open</h1>
      <p className="text-muted-foreground">
        It may have been filled or taken down. There are other jobs that could fit you.
      </p>
      <Button asChild>
        <Link href="/jobs">Browse open jobs</Link>
      </Button>
    </div>
  );
}
