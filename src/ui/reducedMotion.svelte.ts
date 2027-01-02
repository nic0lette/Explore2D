/**
 * Reactive prefers-reduced-motion media query helper for Svelte 5 transitions.
 */

const initial =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

let reduced = $state(initial);

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
  const onChange = (e: MediaQueryListEvent) => {
    reduced = e.matches;
  };
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onChange);
  }
}

export function prefersReducedMotion(): boolean {
  return reduced;
}
