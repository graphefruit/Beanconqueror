import {
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injectable,
  Injector,
  untracked,
} from '@angular/core';

import { Announcer } from '../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { appText } from '../../../services/i18n/app-language';
import { UIToast } from '../../../services/uiToast';
import { isUnderWay } from '../../../stores/brews/field-use-rules';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewEntryState } from './brew-entry-state';
import { BREW_SESSION } from './brew-form-session';
import { formFoot } from './form-foot';

/** The key of its message. */
export const BREW_EMPTIED = 'brew-emptied';

/**
 * "Empty": leaves out what was filled in from an earlier brew, as if prefilling were off. It can
 * be had back as long as its message stands, which is over once the brew begins.
 */
@Injectable()
export class BrewEmptying {
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly until = inject(DestroyRef);
  private readonly editor = inject(BrewEntryEditor);
  private readonly toasts = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly text = appText();

  constructor() {
    const { state } = inject(BREW_SESSION);
    const brew = inject(BrewEntryState);
    effect(() => {
      if (isUnderWay(state()) || !brew.undos().emptied) {
        untracked(() => this.toasts.closeToast(BREW_EMPTIED));
      }
    });
  }

  public async empty(): Promise<void> {
    this.editor.emptyPrefilled();
    const isWanted = await this.toasts.showUndoToast(
      'BREW_SOURCE.EMPTIED',
      undefined,
      {
        key: BREW_EMPTIED,
        until: this.until,
        above: formFoot(this.page),
      },
    );
    if (isWanted && this.editor.takeBack('emptied')) {
      this.announcer.announce(this.text('BREW_SOURCE.EMPTIED_BACK'));
      focusAfterRender(this.injector, () =>
        this.page.querySelector<HTMLElement>('app-form-line button'),
      );
    }
  }
}
