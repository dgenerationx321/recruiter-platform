import type { ComponentProps } from 'react';
import { cn } from '../lib/cn';

/**
 * Wordmark. "TalentBridge" is a working title (docs/roadmap.md §15.1), so the name lives in one
 * place. The mark is two offset pillars joined by a span: a bridge, drawn with geometry only.
 */
export const BRAND_NAME = 'TalentBridge';

export function BrandMark({ className, ...props }: ComponentProps<'svg'>) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden className={cn('size-7', className)} {...props}>
      <rect width="32" height="32" rx="8" fill="var(--color-primary)" />
      <path
        d="M8 23V13.5a8 8 0 0 1 16 0V23"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path d="M8 18h16" stroke="var(--color-accent)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({
  className,
  product,
  ...props
}: ComponentProps<'span'> & { product?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)} {...props}>
      <BrandMark />
      <span className="text-[17px] font-bold tracking-[-0.01em] text-foreground">{BRAND_NAME}</span>
      {product ? (
        <span className="rounded-md border px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">
          {product}
        </span>
      ) : null}
    </span>
  );
}
