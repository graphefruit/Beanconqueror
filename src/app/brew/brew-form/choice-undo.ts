import {
  DestroyRef,
  ElementRef,
  inject,
  Injectable,
  Injector,
} from '@angular/core';

import { Announcer } from '../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { UIToast } from '../../../services/uiToast';
import type { DraftChange } from '../../../stores/brews/brew-draft';
import {
  undoneChoice,
  type ShownBrew,
} from '../../../stores/brews/undone-choice-rules';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormFacts } from './brew-form-facts';
import { BurrInstalling } from './burr-installing';
import { choiceKey } from './choice-key';
import { formFoot } from './form-foot';

const CHOSEN = {
  bean_type: 'bean',
  method_of_preparation: 'method',
  mill: 'mill',
} as const;

/**
 * "Undo" of the last bean, method, grinder or source, in the line of the form as well as in its
 * sheet: it says what becomes of what was entered since, and the focus goes back to what was
 * chosen.
 */
@Injectable()
export class ChoiceUndo {
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly until = inject(DestroyRef);
  private readonly brew = inject(BrewEntryState);
  private readonly editor = inject(BrewEntryEditor);
  private readonly facts = inject(BrewFormFacts);
  private readonly burrs = inject(BurrInstalling);
  private readonly toasts = inject(UIToast);
  private readonly announcer = inject(Announcer);

  public undo(): void {
    const { change } = this.brew.entry().draft;
    const before = this.shown();
    const isStopSet = this.brew.isStopSetSince();
    if (!change) {
      return;
    }
    this.burrs.takeBack();
    if (!this.editor.undoChoice()) {
      return;
    }
    const since = [
      ...change.entered,
      ...(isStopSet ? (['stop'] as const) : []),
    ];
    const { text, isNews } = undoneChoice(since, before, this.shown());
    if (isNews) {
      void this.toasts.showNoteToast(text, false, {
        until: this.until,
        above: formFoot(this.page),
      });
    } else {
      this.announcer.announce(text);
    }
    focusAfterRender(this.injector, () => this.keyOf(change));
  }

  private shown(): ShownBrew {
    return {
      facts: this.facts.now(),
      words: this.facts.words(),
      stop: this.brew.stop(),
    };
  }

  private keyOf({ of }: DraftChange): HTMLElement | null {
    const key =
      of === 'source'
        ? this.page.querySelector<HTMLElement>('app-form-line button')
        : choiceKey(this.page, CHOSEN[of]);
    return key ?? this.page.querySelector('h1');
  }
}
