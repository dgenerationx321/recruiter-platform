import type { ComponentProps } from 'react';
import { cn } from '../lib/cn';

/** 44px tall, 16px text (no iOS zoom on focus), 3:1 outline, red outline when aria-invalid. */
export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      className={cn(
        'flex h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base text-foreground transition-[border-color,box-shadow] duration-150',
        'placeholder:text-muted-foreground/80',
        'focus-visible:border-primary focus-visible:shadow-[0_0_0_3px_var(--color-primary-soft)] focus-visible:outline-none',
        'aria-invalid:border-destructive aria-invalid:focus-visible:shadow-[0_0_0_3px_var(--color-destructive-soft)]',
        'disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70',
        className,
      )}
      {...props}
    />
  );
}
