'use client';

import { Check, ChevronDown, X } from 'lucide-react';
import { Checkbox as CheckboxPrimitive } from 'radix-ui';
import { type ComponentProps, useState } from 'react';
import { cn } from '../lib/cn';

/**
 * Styled native <select>: the OS picker is the most usable option list on phones and is fully
 * accessible out of the box. Use for short, known option lists.
 */
export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <div className="relative">
      <select
        className={cn(
          'h-11 w-full cursor-pointer appearance-none rounded-md border border-input bg-card pr-10 pl-3 text-base text-foreground transition-[border-color,box-shadow] duration-150',
          'focus-visible:border-primary focus-visible:shadow-[0_0_0_3px_var(--color-primary-soft)] focus-visible:outline-none',
          'aria-invalid:border-destructive disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
    </div>
  );
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(
        'min-h-24 w-full rounded-md border border-input bg-card px-3 py-2.5 text-base text-foreground transition-[border-color,box-shadow] duration-150 placeholder:text-muted-foreground/80',
        'focus-visible:border-primary focus-visible:shadow-[0_0_0_3px_var(--color-primary-soft)] focus-visible:outline-none',
        'aria-invalid:border-destructive',
        className,
      )}
      {...props}
    />
  );
}

export function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        'peer flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border border-input bg-card transition-colors duration-150',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        'data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator>
        <Check className="size-3.5" strokeWidth={3} aria-hidden />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

/** A labelled choice row with a description, for role pickers and similar option lists. */
export function ChoiceRow({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
}: {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition-colors hover:bg-subtle has-disabled:cursor-default has-disabled:opacity-60',
        checked && 'border-primary/50 bg-primary-soft/40',
      )}
    >
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onCheckedChange(value === true)}
        className="mt-0.5"
      />
      <span className="grid gap-0.5">
        <span className="text-sm font-semibold">{label}</span>
        {description ? <span className="text-sm text-muted-foreground">{description}</span> : null}
      </span>
    </label>
  );
}

/**
 * Free-text tags: type and press Enter or comma to add, Backspace on an empty field or the ×
 * button to remove. Pasting "a, b, c" adds three tags.
 */
export function TagInput({
  id,
  value,
  onChange,
  placeholder,
  max = 20,
  invalid,
  describedBy,
}: {
  id: string;
  value: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  max?: number;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [draft, setDraft] = useState('');

  function add(raw: string) {
    const incoming = raw
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
    const known = new Set(value.map((tag) => tag.toLowerCase()));
    const next = [...value];
    for (const tag of incoming) {
      if (next.length >= max || known.has(tag.toLowerCase())) continue;
      known.add(tag.toLowerCase());
      next.push(tag);
    }
    if (next.length !== value.length) onChange(next);
    setDraft('');
  }

  return (
    <div
      className={cn(
        'flex min-h-11 w-full flex-wrap items-center gap-1.5 rounded-md border border-input bg-card px-2 py-1.5 transition-[border-color,box-shadow] duration-150',
        'focus-within:border-primary focus-within:shadow-[0_0_0_3px_var(--color-primary-soft)]',
        invalid && 'border-destructive',
      )}
    >
      {value.map((tag) => (
        <span
          key={tag}
          className="inline-flex items-center gap-1 rounded-full bg-muted py-0.5 pr-1 pl-2.5 text-sm font-medium"
        >
          {tag}
          <button
            type="button"
            onClick={() => onChange(value.filter((other) => other !== tag))}
            className="flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-input hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            aria-label={`Remove ${tag}`}
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        onChange={(e) => {
          if (e.target.value.includes(',')) add(e.target.value);
          else setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(draft);
          } else if (e.key === 'Backspace' && draft === '' && value.length > 0) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => add(draft)}
        disabled={value.length >= max}
        placeholder={value.length === 0 ? placeholder : undefined}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        className="h-8 min-w-32 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground/80 disabled:cursor-not-allowed"
      />
    </div>
  );
}
