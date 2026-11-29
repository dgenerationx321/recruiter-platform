'use client';

import { OTPInput, OTPInputContext, REGEXP_ONLY_DIGITS } from 'input-otp';
import { type ComponentProps, useContext } from 'react';
import { cn } from '../lib/cn';

/**
 * Six-box one-time-code input. One real <input> underneath, so paste, SMS autofill
 * (autocomplete="one-time-code") and screen readers work as with a normal field.
 */
export function CodeInput({
  className,
  length = 6,
  invalid,
  ...props
}: Omit<ComponentProps<typeof OTPInput>, 'maxLength' | 'render' | 'children'> & {
  length?: number;
  invalid?: boolean;
}) {
  return (
    <OTPInput
      maxLength={length}
      pattern={REGEXP_ONLY_DIGITS}
      inputMode="numeric"
      autoComplete="one-time-code"
      // The default strategy widens the hidden input by 40px after a delay to make room for
      // password-manager badges, which overflows the viewport on 360px phones.
      pushPasswordManagerStrategy="none"
      aria-invalid={invalid || undefined}
      containerClassName={cn('flex items-center gap-2 has-disabled:opacity-60', className)}
      {...props}
    >
      <div className="flex w-full gap-2">
        {Array.from({ length }, (_, index) => (
          <CodeSlot key={index} index={index} invalid={invalid} />
        ))}
      </div>
    </OTPInput>
  );
}

function CodeSlot({ index, invalid }: { index: number; invalid?: boolean }) {
  const context = useContext(OTPInputContext);
  const slot = context.slots[index];
  const active = slot?.isActive ?? false;
  return (
    <div
      className={cn(
        'relative flex h-13 min-w-0 flex-1 items-center justify-center rounded-md border border-input bg-card font-mono text-xl font-semibold tabular-nums text-foreground transition-[border-color,box-shadow] duration-150 sm:h-14',
        active && 'border-primary shadow-[0_0_0_3px_var(--color-primary-soft)]',
        invalid && 'border-destructive',
        invalid && active && 'shadow-[0_0_0_3px_var(--color-destructive-soft)]',
      )}
    >
      {slot?.char}
      {slot?.hasFakeCaret ? (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="h-6 w-px animate-pulse bg-foreground" />
        </span>
      ) : null}
    </div>
  );
}
