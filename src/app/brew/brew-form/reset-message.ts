import {
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Announcer } from '../../../services/a11y/announcer.service';
import { appText } from '../../../services/i18n/app-language';
import { UIToast } from '../../../services/uiToast';
import { resetText } from '../../../stores/brews/reset-text-rules';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormFacts } from './brew-form-facts';
import { BREW_SESSION } from './brew-form-session';
import { formFoot } from './form-foot';

/** The key of its message. */
export const BREW_RESET = 'brew-reset';

/**
 * Says that a shot was thrown away, however that was done, and what has gone with it. It can be
 * had back as long as the message stands, which is over once the next one begins. To be called in
 * the injection context of the page.
 */
export function injectResetMessage(): void {
  const page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const until = inject(DestroyRef);
  const brew = inject(BrewEntryState);
  const facts = inject(BrewFormFacts);
  const editor = inject(BrewEntryEditor);
  const toasts = inject(UIToast);
  const announcer = inject(Announcer);
  const text = appText();
  /** The rest of the undo is new with each word of the machine. */
  const thrownAway = computed(() => brew.undos().reset?.shot);

  const tell = async () => {
    const { before, after, shot } = brew.undos().reset;
    const { key, params } = resetText(
      facts.momentOf(before, shot.measured),
      after,
    );
    // The bar has other keys from now on, and its place can change with them.
    const above = () => formFoot(page);
    const isWanted = await toasts.showUndoToast(
      key,
      params as Record<string, string>,
      { key: BREW_RESET, until, above },
    );
    if (isWanted && editor.takeBack('reset')) {
      announcer.announce(text('BREW_RESET.BACK'));
    }
  };
  // A draft, or a brew that comes back, has a shot that was thrown away some time ago.
  let isNow = false;
  inject(BREW_SESSION)
    .events$.pipe(takeUntilDestroyed())
    .subscribe((event) => {
      if (event.kind === 'reset') {
        isNow = event.shot !== undefined;
      }
    });
  effect(() => {
    const shot = thrownAway();
    untracked(() => {
      if (shot && isNow) {
        isNow = false;
        void tell();
      } else if (!shot) {
        toasts.closeToast(BREW_RESET);
      }
    });
  });
}
