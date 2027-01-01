import { effect, inject } from '@angular/core';

import { isUnderWay } from '../../../stores/brews/field-use-rules';
import { BREW_SESSION } from '../brew-form/brew-form-session';

/** Ends a sheet as soon as the brew begins, which a scale can do while somebody still chooses. */
export interface UntilBegun {
  /** For `end` of openSheet() or of a question. */
  readonly end: AbortSignal;
  /** To be called once the sheet has closed. */
  readonly stop: () => void;
}

/** To be asked in the injection context of the form. */
export function untilBegun(): UntilBegun {
  const { state } = inject(BREW_SESSION);
  const begun = new AbortController();
  const watch = effect(() => {
    if (isUnderWay(state())) {
      begun.abort();
    }
  });
  return { end: begun.signal, stop: () => watch.destroy() };
}
