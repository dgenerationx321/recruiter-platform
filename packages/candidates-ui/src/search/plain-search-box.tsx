'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import type { InterpretedSearch } from '@recruit/contracts';
import { Badge, Button, Input } from '@recruit/ui';
import { Sparkles } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { EMPTY_SEARCH, type SearchState } from './search-state';

const str = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));

/** The search form's state for what the API understood. */
export function fromInterpreted(r: InterpretedSearch, sort: SearchState['sort']): SearchState {
  const q = r.request;
  return {
    ...EMPTY_SEARCH,
    sort,
    keywords: q.keywords ?? '',
    skills: r.picked.skills,
    locations: r.picked.locations,
    minExp: str(q.minExpYears),
    maxExp: str(q.maxExpYears),
    maxExpectedCtc: str(q.maxExpectedCtcLakhs),
    maxNotice: str(q.maxNoticeDays),
    workModes: q.workModes ?? [],
  };
}

/**
 * v2 search in plain words: "Java devs in Pune, 3–5 yrs, notice under 30 days" fills the
 * filters below; every piece shows as a chip and stays editable.
 */
export function PlainSearchBox({
  onApply,
  sort,
}: {
  onApply: (s: SearchState) => void;
  sort: SearchState['sort'];
}) {
  const api = useApiClient();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chips, setChips] = useState<InterpretedSearch['chips']>([]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (text.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.internal.candidates.interpret(text);
      setChips(result.chips);
      onApply(fromInterpreted(result, sort));
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-2 rounded-xl border bg-card p-4">
      <label htmlFor="plain-search" className="flex items-center gap-2 text-sm font-semibold">
        <Sparkles className="size-4 text-primary" aria-hidden /> Describe who you need
      </label>
      <div className="flex gap-2">
        <Input
          id="plain-search"
          value={text}
          maxLength={300}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Java devs in Pune, 3–5 yrs, notice under 30 days"
          aria-describedby="plain-search-result"
        />
        <Button type="submit" variant="outline" loading={busy}>
          Fill filters
        </Button>
      </div>
      <div id="plain-search-result" aria-live="polite" className="flex flex-wrap gap-1.5">
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {chips.length > 0 ? (
          <span className="text-sm text-muted-foreground">Understood:</span>
        ) : null}
        {chips.map((c) => (
          <Badge key={`${c.kind}-${c.label}`} tone={c.kind === 'keywords' ? 'neutral' : 'brand'}>
            {c.label}
          </Badge>
        ))}
      </div>
    </form>
  );
}
