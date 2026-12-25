import {
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  untracked,
} from '@angular/core';

import { Announcer } from '../../../services/a11y/announcer.service';
import { appText } from '../../../services/i18n/app-language';
import { UIToast } from '../../../services/uiToast';
import { resetText } from '../../../stores/brews/reset-text-rules';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormFacts } from './brew-form-facts';
import { formFoot } from './form-foot';

const MESSAGE = { key: 'brew-reset', inReach: true } as const;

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
      { ...MESSAGE, until, above },
    );
    if (isWanted && editor.takeBack('reset')) {
      announcer.announce(text('BREW_RESET.BACK'));
    }
  };
  effect(() => {
    const shot = thrownAway();
    untracked(() => {
      if (shot) {
        void tell();
      } else {
        toasts.closeToast(MESSAGE.key);
      }
    });
  });
}
