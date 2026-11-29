'use client';

import { cn, Input } from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Search } from 'lucide-react';
import { useDeferredValue, useId, useState } from 'react';

export interface ComboOption {
  id: string;
  name: string;
  hint?: string;
}

/**
 * Type-to-search picker (WAI-ARIA combobox with a listbox popup). Picking an option calls
 * `onSelect` and clears the text, so it works for adding several values one by one.
 * Arrow keys move, Enter picks, Escape closes.
 */
export function SearchCombobox({
  id,
  queryKey,
  search,
  onSelect,
  excludeIds = [],
  placeholder,
  disabled,
  invalid,
  describedBy,
  emptyText = 'No matches',
  ariaLabel,
}: {
  id: string;
  queryKey: readonly unknown[];
  search: (q: string) => Promise<ComboOption[]>;
  onSelect: (option: ComboOption) => void;
  excludeIds?: string[];
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  emptyText?: string;
  /** When there is no visible <label for={id}>. */
  ariaLabel?: string;
}) {
  const listId = useId();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = useDeferredValue(text.trim());

  const results = useQuery({
    queryKey: [...queryKey, q],
    queryFn: () => search(q),
    enabled: open,
    staleTime: 60_000,
  });
  const options = (results.data ?? []).filter((option) => !excludeIds.includes(option.id));
  const current = options[Math.min(active, options.length - 1)];

  function pick(option: ComboOption | undefined) {
    if (!option) return;
    onSelect(option);
    setText('');
    setActive(0);
  }

  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        aria-activedescendant={open && current ? `${listId}-${current.id}` : undefined}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        disabled={disabled}
        placeholder={placeholder}
        value={text}
        className="pl-9"
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, Math.max(options.length - 1, 0)));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === 'Enter') {
            if (open && current) {
              e.preventDefault();
              pick(current);
            }
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-40 mt-1 max-h-64 animate-fade-in overflow-y-auto rounded-lg border bg-card p-1 shadow-pop"
        >
          {results.isPending ? (
            <li className="flex items-center gap-2 px-3 py-2.5 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Searching…
            </li>
          ) : options.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-muted-foreground">{emptyText}</li>
          ) : (
            options.map((option, index) => (
              <li
                key={option.id}
                id={`${listId}-${option.id}`}
                role="option"
                aria-selected={option === current}
                // mousedown, not click: picking must happen before the input's blur closes the list.
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(option);
                }}
                onMouseEnter={() => setActive(index)}
                className={cn(
                  'flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-sm',
                  option === current && 'bg-muted',
                )}
              >
                <span className="font-medium">{option.name}</span>
                {option.hint ? (
                  <span className="truncate text-xs text-muted-foreground">{option.hint}</span>
                ) : null}
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
