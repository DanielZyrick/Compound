"use client";

import { useEffect, useRef } from "react";

/**
 * Keyboard focus for an inline "Are you sure?". The question replaces the
 * button that asked it, so without this, focus would fall back to the top of
 * the page. When the question appears, focus moves to its Cancel button; when
 * it goes (cancelled), focus goes back to the button that asked.
 *
 * `open` is the key of what's being confirmed (a note's id, say), or null.
 * Put `askId(key)` on the button that asks and `cancelId(key)` on Cancel.
 */
export function useInlineConfirm(name: string, open: string | null) {
  const askId = (key: string) => `${name}-${key}-ask`;
  const cancelId = (key: string) => `${name}-${key}-cancel`;
  const previous = useRef<string | null>(null);

  useEffect(() => {
    const was = previous.current;
    previous.current = open;
    if (open !== null && open !== was) document.getElementById(`${name}-${open}-cancel`)?.focus();
    else if (open === null && was !== null) document.getElementById(`${name}-${was}-ask`)?.focus();
  }, [name, open]);

  return { askId, cancelId };
}
