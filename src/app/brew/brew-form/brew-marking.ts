import { DestroyRef, ElementRef, inject, Injectable } from '@angular/core';

import { appText } from '../../../services/i18n/app-language';
import { UIToast } from '../../../services/uiToast';
import { storedOne } from '../../../stores/brews/brew-choice-rules';
import { formerBestBrews } from '../../../stores/brews/brew-command-rules';
import type { BrewMarks } from '../../../stores/brews/brew-entry-rules';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormSources } from './brew-form-sources';
import { formFoot } from './form-foot';

/** Marks the brew, and says so where another one of its bean loses the mark to it on saving. */
@Injectable()
export class BrewMarking {
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly until = inject(DestroyRef);
  private readonly brew = inject(BrewEntryState);
  private readonly editor = inject(BrewEntryEditor);
  private readonly sources = inject(BrewFormSources);
  private readonly toasts = inject(UIToast);
  private readonly text = appText();

  public mark(as: keyof BrewMarks, isOn: boolean): void {
    this.editor.mark(as, isOn);
    if (as !== 'best') {
      return;
    }
    const bean = isOn ? this.beanThatHasAnother() : undefined;
    if (!bean) {
      this.toasts.closeHint();
      return;
    }
    void this.toasts.showNoteToast(
      this.text('BREW_AFTER.FORMER_BEST', { bean }),
      false,
      { until: this.until, above: formFoot(this.page) },
    );
  }

  /** Its name; the best brew of several beans counts for the first of them. */
  private beanThatHasAnother(): string | undefined {
    const { draft, uuid, stored } = this.brew.entry();
    const { bean: one, bean_parts } = draft.values;
    const bean = bean_parts?.[0]?.bean ?? one;
    if (!bean || stored?.best_brew) {
      return undefined;
    }
    const own = stored?.config.uuid ?? uuid;
    const formers = formerBestBrews(
      this.sources.brewsWithBean(bean),
      bean,
      own,
    );
    return formers.length > 0
      ? storedOne(this.sources.choice().beans, bean)?.name
      : undefined;
  }
}
