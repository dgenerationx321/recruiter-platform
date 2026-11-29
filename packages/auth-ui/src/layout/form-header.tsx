import type { ReactNode } from 'react';

/** Heading block at the top of each auth step. Focusable so step changes move focus here. */
export function FormHeader({
  title,
  description,
  icon,
  id,
}: {
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  id?: string;
}) {
  return (
    <div className="mb-7 grid gap-2">
      {icon ? (
        <div className="mb-2 flex size-11 items-center justify-center rounded-lg bg-primary-soft text-primary [&_svg]:size-5">
          {icon}
        </div>
      ) : null}
      <h1
        id={id}
        tabIndex={-1}
        className="text-[1.75rem] leading-tight font-semibold tracking-[-0.02em] text-foreground outline-none"
      >
        {title}
      </h1>
      {description ? (
        <p className="text-[15px] leading-relaxed text-pretty text-muted-foreground">
          {description}
        </p>
      ) : null}
    </div>
  );
}
