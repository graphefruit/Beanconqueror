import { signal } from '@angular/core';

// One listener for all cards: a turn or a new window size may change what
// fits. An app-wide singleton, so it is never removed.
const windowSize = signal(0);
let listening = false;

/** A count that goes up whenever the window changes its size. */
export function windowSizes(): () => number {
  if (!listening) {
    listening = true;
    window.addEventListener('resize', () => windowSize.update((n) => n + 1));
  }
  return windowSize;
}
