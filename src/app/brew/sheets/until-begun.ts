import { effect, inject, Injector } from '@angular/core';

import { isUnderWay } from '../../../stores/brews/field-use-rules';
import { BREW_SESSION } from '../brew-form/brew-form-session';

/** Ends a sheet as soon as there is nothing to choose in it any more. */
export interface SheetEnd {
  /** For `end` of openSheet() or of a question. */
  readonly end: AbortSignal;
  /** To be called once the sheet has closed. */
  readonly stop: () => void;
}

/** Once `isOver`; without an injector to be asked in the injection context of the form. */
export function endOnce(
  isOver: () => boolean,
  injector = inject(Injector),
): SheetEnd {
  const over = new AbortController();
  const watch = effect(
    () => {
      if (isOver()) {
        over.abort();
      }
    },
    { injector },
  );
  return { end: over.signal, stop: () => watch.destroy() };
}

/** Once the brew begins, which a scale can do while somebody still chooses. */
export function untilBegun(): SheetEnd {
  const { state } = inject(BREW_SESSION);
  return endOnce(() => isUnderWay(state()));
}
