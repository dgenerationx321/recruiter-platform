'use client';

import { useApiClient, useCan } from '@recruit/auth-client/react';
import { describeError, ExportButton } from '@recruit/auth-ui';
import { CANDIDATE_SEARCH_SORTS, type CandidateSearchSort } from '@recruit/contracts';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  EmptyState,
  Input,
  Select,
  Skeleton,
} from '@recruit/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  ChevronLeft,
  ChevronRight,
  FileUp,
  Search,
  SlidersHorizontal,
  UserPlus,
  UsersRound,
} from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useEffect, useState, useSyncExternalStore } from 'react';
import { CANDIDATES_KEY } from '../lib/format';
import { ResultCard } from './result-card';
import { SearchFilters } from './search-filters';
import {
  activeFilterCount,
  EMPTY_SEARCH,
  loadSearch,
  rangeProblems,
  saveSearch,
  type SearchState,
  toRequest,
} from './search-state';
import { PlainSearchBox } from './plain-search-box';

const PAGE_SIZE = 20;

const SORT_LABEL: Record<CandidateSearchSort, string> = {
  relevance: 'Best match',
  recent: 'Recently updated',
  experience: 'Most experienced',
};

/** Waits for typing to pause before searching on number fields. */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

const noSubscribe = () => () => {};

/**
 * FR-REC-05: the candidate database. Keywords run when submitted; filters apply as they change.
 * The last search is kept for the tab, so going back from a profile returns to the same page.
 * It lives in sessionStorage, so the screen renders on the client only (no hydration mismatch).
 */
export function CandidateSearch(props: SearchProps) {
  const onClient = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  return onClient ? <SearchScreen {...props} /> : <ResultsSkeleton />;
}

interface SearchProps {
  basePath: string;
  canAdd: boolean;
  canImport: boolean;
}

function SearchScreen({ basePath, canAdd, canImport }: SearchProps) {
  const api = useApiClient();
  const [saved] = useState(loadSearch);
  const [state, setState] = useState<SearchState>(saved?.state ?? EMPTY_SEARCH);
  const [draft, setDraft] = useState(saved?.state.keywords ?? '');
  const [page, setPage] = useState(saved?.page ?? 1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const canExport = useCan('candidates.candidate.export');

  useEffect(() => saveSearch(state, page), [state, page]);

  const settled = useDebounced(state, 350);
  const valid = Object.keys(rangeProblems(settled)).length === 0;
  const request = toRequest(settled, page, PAGE_SIZE);
  const results = useQuery({
    queryKey: [...CANDIDATES_KEY, 'search', request],
    queryFn: () => api.internal.candidates.search(request),
    enabled: valid,
    placeholderData: keepPreviousData,
  });

  function patch(next: Partial<SearchState>) {
    setState((s) => ({ ...s, ...next }));
    setPage(1);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    // Searching the same words again means "look again": new profiles may have been indexed.
    if (draft.trim() === state.keywords.trim()) void results.refetch();
    else patch({ keywords: draft });
  }

  function clearAll() {
    setState({ ...EMPTY_SEARCH, sort: state.sort });
    setDraft('');
    setPage(1);
  }

  const filterCount = activeFilterCount(state);
  const data = results.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const searching = state.keywords !== '' || filterCount > 0;

  return (
    <div className="grid gap-5">
      <PlainSearchBox
        sort={state.sort}
        onApply={(next) => {
          setState(next);
          setDraft(next.keywords);
          setPage(1);
        }}
      />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        <form role="search" onSubmit={submit} className="grid flex-1 gap-1.5">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder='e.g. java AND (spring OR kafka) NOT "team lead"'
                aria-label="Keywords"
                aria-describedby="candidate-keywords-hint"
                maxLength={500}
                className="pl-9"
              />
            </div>
            <Button type="submit">Search</Button>
          </div>
          <p id="candidate-keywords-hint" className="text-xs text-muted-foreground">
            Searches names, titles, skills, employers and resume text. Use AND, OR, NOT, “exact
            phrases” and brackets.
          </p>
        </form>
        {canAdd || canImport ? (
          <div className="flex shrink-0 gap-2">
            {canImport ? (
              <Button asChild variant="outline">
                <Link href={`${basePath}/imports`}>
                  <FileUp aria-hidden /> Import
                </Link>
              </Button>
            ) : null}
            {canAdd ? (
              <Button asChild>
                <Link href={`${basePath}/new`}>
                  <UserPlus aria-hidden /> Add candidate
                </Link>
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
        <aside
          aria-label="Filters"
          className="hidden rounded-xl border bg-card p-5 shadow-card lg:sticky lg:top-20 lg:block"
        >
          <div className="mb-5 flex items-center justify-between">
            <h2 className="font-semibold">Filters</h2>
            {filterCount > 0 ? (
              <button
                type="button"
                onClick={clearAll}
                className="cursor-pointer text-sm font-semibold text-primary hover:underline"
              >
                Clear all
              </button>
            ) : null}
          </div>
          <SearchFilters state={state} onChange={patch} idPrefix="side" />
        </aside>

        <section aria-labelledby="candidate-results" className="grid min-w-0 gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="candidate-results" className="text-sm font-semibold" aria-live="polite">
              {data
                ? `${data.total.toLocaleString('en-IN')}${data.totalIsLowerBound ? '+' : ''} candidate${data.total === 1 ? '' : 's'}`
                : 'Searching…'}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {canExport && data && data.total > 0 ? (
                <ExportButton
                  key={JSON.stringify({ ...request, page: 1 })}
                  start={() => api.internal.candidates.export({ ...request, page: 1 })}
                />
              ) : null}
              <Button variant="outline" className="lg:hidden" onClick={() => setFiltersOpen(true)}>
                <SlidersHorizontal aria-hidden /> Filters
                {filterCount > 0 ? (
                  <span className="ml-0.5 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
                    {filterCount}
                  </span>
                ) : null}
              </Button>
              <label htmlFor="candidate-sort" className="sr-only">
                Sort by
              </label>
              <Select
                id="candidate-sort"
                value={state.sort}
                onChange={(e) => patch({ sort: e.target.value as CandidateSearchSort })}
                className="h-10 w-44 text-sm"
              >
                {CANDIDATE_SEARCH_SORTS.map((sort) => (
                  <option key={sort} value={sort}>
                    {SORT_LABEL[sort]}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {results.isError ? (
            <Alert tone="error" title="Search did not run">
              {describeError(results.error)}
            </Alert>
          ) : null}

          {!data ? (
            <ResultsSkeleton />
          ) : data.items.length === 0 ? (
            <EmptyState
              icon={<UsersRound />}
              title={searching ? 'No candidates match' : 'No candidates yet'}
              description={
                searching
                  ? 'Loosen a filter, or use OR between keywords.'
                  : 'Add candidates one by one or import a zip of resumes.'
              }
              action={
                searching ? (
                  <Button variant="outline" onClick={clearAll}>
                    Clear search
                  </Button>
                ) : canImport ? (
                  <Button asChild>
                    <Link href={`${basePath}/imports`}>
                      <FileUp aria-hidden /> Import candidates
                    </Link>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ul
              className={`grid gap-3 transition-opacity ${results.isPlaceholderData ? 'opacity-60' : ''}`}
            >
              {data.items.map((hit) => (
                <li key={hit.id}>
                  <ResultCard
                    hit={hit}
                    href={`${basePath}/${hit.id}`}
                    pickedSkills={state.skills.map((s) => s.name)}
                  />
                </li>
              ))}
            </ul>
          )}

          {data && pages > 1 ? (
            <nav aria-label="Result pages" className="flex items-center justify-between gap-3 pt-2">
              <Button
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft aria-hidden /> Previous
              </Button>
              <span className="text-sm text-muted-foreground tabular-nums">
                Page {page} of {pages.toLocaleString('en-IN')}
              </span>
              <Button
                variant="outline"
                disabled={page >= pages || page * PAGE_SIZE >= 10_000}
                onClick={() => setPage((p) => p + 1)}
              >
                Next <ChevronRight aria-hidden />
              </Button>
            </nav>
          ) : null}
        </section>
      </div>

      <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
        {/* Focus the dialog itself: focusing the skills picker would pop its list open. */}
        <DialogContent onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogHeader title="Filters" />
          <DialogBody>
            <SearchFilters state={state} onChange={patch} idPrefix="sheet" />
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={clearAll} disabled={filterCount === 0}>
              Clear all
            </Button>
            <Button onClick={() => setFiltersOpen(false)}>
              {data ? `Show ${data.total.toLocaleString('en-IN')} results` : 'Done'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div className="grid gap-3" aria-hidden>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-40 rounded-xl" />
      ))}
    </div>
  );
}
