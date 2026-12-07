import { flushSync } from 'react-dom';

/**
 * Progressive-enhancement wrapper around the Same-Document View Transitions API.
 * Respects `prefers-reduced-motion: reduce` and falls back cleanly on unsupported browsers.
 */
export const runViewTransition = (updateFn, { focusSelector = null } = {}) => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    updateFn();
    return;
  }

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReduced || typeof document.startViewTransition !== 'function') {
    updateFn();
    if (focusSelector) {
      requestAnimationFrame(() => {
        document.querySelector(focusSelector)?.focus?.({ preventScroll: true });
      });
    }
    return;
  }

  try {
    const transition = document.startViewTransition(() => {
      flushSync(() => {
        updateFn();
      });
    });

    if (focusSelector && transition?.finished) {
      transition.finished.finally(() => {
        document.querySelector(focusSelector)?.focus?.({ preventScroll: true });
      });
    }
  } catch {
    updateFn();
  }
};
