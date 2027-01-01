import { ElementRef, inject } from '@angular/core';

import { isUnderWay } from '../../../stores/brews/field-use-rules';
import { BREW_SESSION } from './brew-form-session';

/**
 * The bar of the form in `page`: a sheet can end above it, and a message of the form stands there.
 * None where it ends the paper, as it does at very large text: then nothing has to leave it free.
 */
export function formFoot(page: HTMLElement): HTMLElement | undefined {
  const foot = page.querySelector<HTMLElement>('app-form-foot');
  return foot && !foot.closest('ion-content') ? foot : undefined;
}

/** What a sheet has to end above, see `openSheet()`: the bar of a brew that is under way. */
export function injectBarInUse(): () => HTMLElement | undefined {
  const page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const { state } = inject(BREW_SESSION);
  return () => (isUnderWay(state()) ? formFoot(page) : undefined);
}
