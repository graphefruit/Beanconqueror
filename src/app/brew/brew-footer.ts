import { computed, linkedSignal, Signal } from '@angular/core';
import {
  takeUntilDestroyed,
  toObservable,
  toSignal,
} from '@angular/core/rxjs-interop';

import { EMPTY, fromEvent, map, merge, switchMap, timer } from 'rxjs';

import type { BrewBarPhase } from '../../interfaces/brew/brew-bar';

/**
 * Ionic takes up to 400 ms to move the field with the focus above the
 * keyboard, and does not count in a bar that stands there.
 */
const FIELD_MOVED_MS = 450;

/** Whether the keyboard is open; Capacitor tells when it is about to come or go. */
function injectKeyboardOpen(): Signal<boolean> {
  return toSignal(
    merge(
      fromEvent(window, 'keyboardWillShow').pipe(map(() => true)),
      fromEvent(window, 'keyboardWillHide').pipe(map(() => false)),
    ),
    { initialValue: false },
  );
}

/**
 * Whether a brew form shows the bar below its fields. The open keyboard leaves
 * them little room, so the bar goes. A brew that runs keeps it, as "Done" has
 * to stay in reach, and the field that is typed into stays in view above it.
 * Once above the keyboard, the bar stays until that closes, so it does not go
 * from under the finger that ends the brew.
 */
export function injectFooterShown(
  phase: () => BrewBarPhase | undefined,
): Signal<boolean> {
  const keyboardOpen = injectKeyboardOpen();
  const shown = linkedSignal<{ open: boolean; running: boolean }, boolean>({
    source: () => ({ open: keyboardOpen(), running: phase() === 'running' }),
    computation: ({ open, running }, before) =>
      !open || running || (before?.source.open === true && before.value),
  });
  const overKeyboard = computed(() => keyboardOpen() && shown());
  merge(toObservable(overKeyboard), fromEvent(window, 'keyboardDidShow'))
    .pipe(
      switchMap(() => (overKeyboard() ? timer(FIELD_MOVED_MS) : EMPTY)),
      takeUntilDestroyed(),
    )
    .subscribe(() =>
      document.activeElement?.scrollIntoView({ block: 'nearest' }),
    );
  return shown;
}
