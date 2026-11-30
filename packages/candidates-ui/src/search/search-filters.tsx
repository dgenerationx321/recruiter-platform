'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { WORK_MODE_LABEL, WORK_MODES } from '@recruit/contracts';
import { SearchCombobox } from '@recruit/jobs-ui';
import { cn, FieldError, Input, Select } from '@recruit/ui';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  ACTIVE_OPTIONS,
  NOTICE_OPTIONS,
  type Picked,
  rangeProblems,
  type SearchState,
} from './search-state';

/**
 * The FR-REC-05 filters. Shown as a side panel on wide screens and inside a dialog on phones;
 * every change applies at once (number fields after a short pause).
 */
export function SearchFilters({
  state,
  onChange,
  idPrefix,
}: {
  state: SearchState;
  onChange: (patch: Partial<SearchState>) => void;
  idPrefix: string;
}) {
  const api = useApiClient();
  const problems = rangeProblems(state);
  const id = (name: string) => `${idPrefix}-${name}`;

  return (
    <div className="grid gap-6">
      <Group label="Skills" htmlFor={id('skills')}>
        <SearchCombobox
          id={id('skills')}
          queryKey={['masters', 'skills']}
          search={(q) => api.masters.lookup('skills', { q, limit: 10 })}
          excludeIds={state.skills.map((s) => s.id)}
          onSelect={(o) => onChange({ skills: [...state.skills, { id: o.id, name: o.name }] })}
          disabled={state.skills.length >= 20}
          placeholder="Add a skill"
          emptyText="No matching skill"
        />
        <Chips
          items={state.skills}
          label="Selected skills"
          onRemove={(sid) => onChange({ skills: state.skills.filter((s) => s.id !== sid) })}
        />
        {state.skills.length > 1 ? (
          <Segmented
            label="Match"
            value={state.skillMatch}
            options={[
              { value: 'all', label: 'All skills' },
              { value: 'any', label: 'Any skill' },
            ]}
            onChange={(skillMatch) => onChange({ skillMatch })}
          />
        ) : null}
      </Group>

      <Group label="Experience (years)">
        <Range
          ids={[id('min-exp'), id('max-exp')]}
          values={[state.minExp, state.maxExp]}
          onChange={([minExp, maxExp]) => onChange({ minExp, maxExp })}
          step="0.5"
          error={problems.exp}
          errorId={id('exp-error')}
        />
      </Group>

      <Group label="Current CTC (lakhs per year)">
        <Range
          ids={[id('min-ctc'), id('max-ctc')]}
          values={[state.minCtc, state.maxCtc]}
          onChange={([minCtc, maxCtc]) => onChange({ minCtc, maxCtc })}
          step="0.5"
          error={problems.ctc}
          errorId={id('ctc-error')}
        />
      </Group>

      <Group label="Expected CTC up to (lakhs)" htmlFor={id('expected')}>
        <Input
          id={id('expected')}
          type="number"
          inputMode="decimal"
          min={0}
          step="0.5"
          placeholder="Any"
          value={state.maxExpectedCtc}
          onChange={(e) => onChange({ maxExpectedCtc: e.target.value })}
        />
      </Group>

      <Group label="Notice period" htmlFor={id('notice')}>
        <Select
          id={id('notice')}
          value={state.maxNotice}
          onChange={(e) => onChange({ maxNotice: e.target.value })}
        >
          <option value="">Any</option>
          {NOTICE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Group>

      <Group label="Location" htmlFor={id('locations')}>
        <SearchCombobox
          id={id('locations')}
          queryKey={['masters', 'locations']}
          search={(q) => api.masters.lookup('locations', { q, limit: 10 })}
          excludeIds={state.locations.map((l) => l.id)}
          onSelect={(o) =>
            onChange({ locations: [...state.locations, { id: o.id, name: o.name }] })
          }
          disabled={state.locations.length >= 20}
          placeholder="City or state"
          emptyText="No matching place"
        />
        <p className="text-xs text-muted-foreground">Current or preferred location.</p>
        <Chips
          items={state.locations}
          label="Selected locations"
          onRemove={(lid) => onChange({ locations: state.locations.filter((l) => l.id !== lid) })}
        />
      </Group>

      <Group label="Work mode">
        <div className="flex flex-wrap gap-2">
          {WORK_MODES.map((mode) => {
            const on = state.workModes.includes(mode);
            return (
              <Toggle
                key={mode}
                pressed={on}
                onClick={() =>
                  onChange({
                    workModes: on
                      ? state.workModes.filter((m) => m !== mode)
                      : [...state.workModes, mode],
                  })
                }
              >
                {WORK_MODE_LABEL[mode]}
              </Toggle>
            );
          })}
        </div>
      </Group>

      <Group label="Last active" htmlFor={id('active')}>
        <Select
          id={id('active')}
          value={state.activeWithin}
          onChange={(e) => onChange({ activeWithin: e.target.value })}
        >
          <option value="">Any time</option>
          {ACTIVE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
        <p className="text-xs text-muted-foreground">
          Only candidates who signed in to the portal have an activity date.
        </p>
      </Group>
    </div>
  );
}

function Group({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  // One control: a label. Several (a range, toggles): a fieldset named by its legend.
  if (htmlFor) {
    return (
      <div className="grid gap-2">
        <label htmlFor={htmlFor} className="text-sm font-semibold">
          {label}
        </label>
        {children}
      </div>
    );
  }
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-semibold">{label}</legend>
      {children}
    </fieldset>
  );
}

function Range({
  ids,
  values,
  onChange,
  step,
  error,
  errorId,
}: {
  ids: [string, string];
  values: [string, string];
  onChange: (values: [string, string]) => void;
  step: string;
  error: string | undefined;
  errorId: string;
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {(['Min', 'Max'] as const).map((label, i) => (
          <div key={label} className="grid gap-1">
            <label htmlFor={ids[i]} className="text-xs text-muted-foreground">
              {label}
            </label>
            <Input
              id={ids[i]}
              type="number"
              inputMode="decimal"
              min={0}
              step={step}
              placeholder="Any"
              value={values[i]}
              aria-invalid={error && i === 1 ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              onChange={(e) =>
                onChange(i === 0 ? [e.target.value, values[1]] : [values[0], e.target.value])
              }
            />
          </div>
        ))}
      </div>
      <FieldError id={errorId}>{error}</FieldError>
    </>
  );
}

export function Chips({
  items,
  label,
  onRemove,
}: {
  items: Picked[];
  label: string;
  onRemove: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={label}>
      {items.map((item) => (
        <li
          key={item.id}
          className="inline-flex h-8 items-center gap-1 rounded-full border border-primary/30 bg-primary-soft pr-1 pl-3 text-sm font-medium text-primary-soft-foreground"
        >
          {item.name}
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            aria-label={`Remove ${item.name}`}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Toggle({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'h-9 cursor-pointer rounded-full border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        pressed
          ? 'border-foreground bg-foreground text-background'
          : 'border-border bg-card text-muted-foreground hover:border-input hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid grid-cols-2 rounded-lg border bg-muted p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-8 cursor-pointer rounded-md text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring',
            o.value === value
              ? 'bg-card text-foreground shadow-card'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
