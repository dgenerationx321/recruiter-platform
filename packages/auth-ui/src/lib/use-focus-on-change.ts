'use client';

import { useEffect, useRef } from 'react';

/**
 * Moves keyboard and screen-reader focus to the element with `id` whenever `key` changes
 * (e.g. the heading of a new step or an error summary), skipping the first render.
 */
export function useFocusOnChange(id: string, key: unknown): void {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    document.getElementById(id)?.focus();
  }, [id, key]);
}
