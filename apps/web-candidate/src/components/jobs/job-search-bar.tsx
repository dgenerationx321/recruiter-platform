'use client';

import { Button, cn } from '@recruit/ui';
import { MapPin, Search } from 'lucide-react';
import { useT } from '../locale';

/**
 * Keywords and place. A plain GET form, so search works before (or without) JavaScript and every
 * search is a link people can share.
 */
export function JobSearchBar({
  q = '',
  location = '',
  className,
  size = 'md',
}: {
  q?: string;
  location?: string;
  className?: string;
  size?: 'md' | 'lg';
}) {
  const t = useT();
  const field =
    'flex min-w-0 flex-1 items-center gap-2 px-3 focus-within:bg-subtle/60 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground';
  const input =
    'h-full w-full min-w-0 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground';
  return (
    <form
      action="/jobs"
      method="get"
      role="search"
      aria-label={t('search.label')}
      className={cn(
        'flex flex-col gap-2 rounded-xl border bg-card p-1.5 shadow-sm sm:flex-row sm:items-stretch sm:gap-0',
        className,
      )}
    >
      <label className={cn(field, size === 'lg' ? 'h-12' : 'h-11', 'rounded-lg')}>
        <Search aria-hidden />
        <span className="sr-only">{t('search.keywords')}</span>
        <input
          type="search"
          name="q"
          defaultValue={q}
          maxLength={200}
          placeholder={t('search.keywordsPlaceholder')}
          className={input}
        />
      </label>
      <span aria-hidden className="mx-1 hidden w-px self-stretch bg-border sm:block" />
      <label className={cn(field, size === 'lg' ? 'h-12' : 'h-11', 'rounded-lg sm:max-w-[16rem]')}>
        <MapPin aria-hidden />
        <span className="sr-only">{t('search.place')}</span>
        <input
          type="text"
          name="location"
          defaultValue={location}
          maxLength={100}
          placeholder={t('search.place')}
          autoComplete="address-level2"
          className={input}
        />
      </label>
      <Button type="submit" size={size === 'lg' ? 'lg' : 'default'} className="sm:ml-1.5">
        {t('search.submit')}
      </Button>
    </form>
  );
}
