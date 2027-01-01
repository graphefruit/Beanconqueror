import { computed, ElementRef, inject, Injectable } from '@angular/core';

import type { BrewAction } from '../../../brew-session/brew-session';
import { UIToast } from '../../../services/uiToast';
import { storedOne } from '../../../stores/brews/brew-choice-rules';
import { BrewEntryState } from './brew-entry-state';
import { BREW_FORM_MODE } from './brew-form-mode';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';
import { choiceKey } from './choice-key';
import { FormFocus } from './form-focus';
import { formFoot } from './form-foot';
import type { ChoiceKind } from './head/choice-view';
import { missingText, offeredKinds } from './head/choice-view-rules';
import { LiveLayer } from './live-layer';

const KINDS: readonly ChoiceKind[] = ['bean', 'method', 'mill'];

/** What begins a brew, or waits for that. */
const BEGINS: ReadonlySet<BrewAction> = new Set<BrewAction>([
  'start',
  'waitForMachine',
  'waitForScale',
]);

/** A new brew needs a bean, a method and a grinder: whoever begins one without is led there. */
@Injectable()
export class BrewNeeds {
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly isStored = inject(BREW_FORM_MODE).session.stored;
  private readonly session = inject(BREW_SESSION);
  private readonly brew = inject(BrewEntryState);
  private readonly sources = inject(BrewFormSources);
  private readonly focus = inject(FormFocus);
  private readonly live = inject(LiveLayer);
  private readonly toasts = inject(UIToast);

  /** See `offeredKinds()`. */
  public readonly offered = computed(() => offeredKinds(this.sources.choice()));
  public readonly isNothingThere = computed(() =>
    KINDS.every((kind) => !this.offered()[kind]),
  );
  private readonly missing = computed(() => {
    const { bean, method_of_preparation, mill } =
      this.brew.entry().draft.values;
    const { beans, methods, mills } = this.sources.choice();
    const isThere: Readonly<Record<ChoiceKind, boolean>> = {
      bean: storedOne(beans, bean) !== undefined,
      method: storedOne(methods, method_of_preparation) !== undefined,
      mill: storedOne(mills, mill) !== undefined,
    };
    return KINDS.find((kind) => !isThere[kind]);
  });

  /** True where something is missing, which the user is told and led to. */
  public stops(action: BrewAction | 'save'): boolean {
    // A shot that is there is saved, whatever it lacks.
    const isToCome = !this.isStored && this.session.state().phase === 'before';
    const counts = action === 'save' || BEGINS.has(action);
    const missing = this.missing();
    if (!isToCome || !counts || !missing) {
      return false;
    }
    void this.toasts.showNoteToast(
      missingText(missing, this.offered()[missing]),
      true,
      { above: formFoot(this.page) },
    );
    const row = () => choiceKey(this.page, missing);
    if (this.live.isOpen()) {
      this.live.close(row);
    } else {
      this.focus.leadTo(row);
    }
    return true;
  }
}
