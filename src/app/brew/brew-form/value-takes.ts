import { DestroyRef, inject, Injectable, signal } from '@angular/core';

import { STEPPER_VALUE_KEY } from '../../../components/ui/stepper/stepper.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { appText } from '../../../services/i18n/app-language';
import type { DraftField } from '../../../stores/brews/brew-draft';
import { fieldView } from '../../../stores/brews/field-view-rules';
import type { GrindStep } from '../../../stores/brews/grind-step-rules';
import { NO_VALUE } from '../../../stores/core/number-text';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewFormFacts } from './brew-form-facts';
import { BREW_SESSION } from './brew-form-session';
import { saidGrind } from './plate/grind-view-rules';
import type { ToldAs } from './told';

/** The weights that go in as they lie on the scale, with nothing to take off. */
const AS_WEIGHED = ['grind_weight', 'bean_weight_in', 'brew_quantity'] as const;

type AsWeighed = (typeof AS_WEIGHED)[number];

/** What has come of a tap on the sign of the scale at a field. */
export interface ScaleAnswer {
  readonly field: DraftField;
  /** How many weights this form has taken by now, so that the same one is another answer. */
  readonly taken?: number;
  /** What the scale shows in the place of a weight, "0 g", or "–" while it sends none. */
  readonly shows?: string;
}

function isAsWeighed(field: DraftField): field is AsWeighed {
  return (AS_WEIGHED as readonly DraftField[]).includes(field);
}

/** For so long a number says what the scale shows where there was nothing to take. */
const SAYS_SO_MS = 4000;

/**
 * Values that come from somewhere else than the keyboard: a device, what the app knows, or a step
 * from the one that is there. Each is said, as the focus stays on the key that was tapped.
 */
@Injectable()
export class ValueTakes {
  private readonly editor = inject(BrewEntryEditor);
  private readonly facts = inject(BrewFormFacts);
  private readonly readings = inject(BREW_SESSION).readings;
  private readonly announcer = inject(Announcer);
  private readonly names = inject(BrewBeanNames);
  private readonly translated = appText();
  private readonly lastAnswer = signal<ScaleAnswer | undefined>(undefined);
  private taken = 0;
  private pause: number | undefined;

  /** The last one; that there was nothing to take stands there for a moment only. */
  public readonly scaleAnswer = this.lastAnswer.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => window.clearTimeout(this.pause));
  }

  public take({ field, from, text, bean }: ToldAs<'take'>): void {
    switch (from) {
      case 'suggestion':
        this.editor.takeSuggestion(field);
        return;
      case 'last':
        this.editor.put(field, { [field]: text });
        this.sayGrind();
        return;
      case 'scale':
        // What several beans have left on the scale is not taken off yet, nor a vessel.
        if (isAsWeighed(field) && bean === undefined) {
          this.weigh(field);
        }
        return;
      case 'refractometer':
        // It hands over nothing yet.
        return;
    }
  }

  /** A grind size finer or coarser. */
  public step(by: GrindStep): void {
    this.editor.step(by);
    this.sayGrind();
  }

  /** With nothing on the scale nothing changes: only somebody who types makes a 0. */
  private weigh(field: AsWeighed): void {
    const { onScale } = this.readings.latest();
    if (onScale > 0) {
      this.editor.put(field, { [field]: onScale }, 'measured');
      this.answer({ field, taken: ++this.taken });
      this.say(field);
    } else if (onScale === undefined) {
      this.answer({ field, shows: NO_VALUE });
      this.announcer.announce(this.translated('BREW_PLATE.NO_WEIGHT'));
    } else {
      // Whole grams say enough, but no "-0 g".
      const shows = this.names.grams(Math.round(onScale) || 0);
      this.answer({ field, shows });
      this.announcer.announce(
        this.translated('BREW_PLATE.NOTHING_TAKEN', { reading: shows }),
      );
    }
  }

  private answer(answer: ScaleAnswer): void {
    window.clearTimeout(this.pause);
    this.lastAnswer.set(answer);
    if (answer.shows) {
      this.pause = window.setTimeout(
        () => this.lastAnswer.set(undefined),
        SAYS_SO_MS,
      );
    }
  }

  /** While a key is held down the next one comes before the last one was said. */
  private sayGrind(): void {
    const { grind_size } = this.facts.now().shown.values;
    const grind = saidGrind(grind_size, this.facts.words());
    this.announcer.announce(
      this.translated('MILL_GRIND_SIZE_SAY', { grind }),
      'polite',
      STEPPER_VALUE_KEY,
    );
  }

  private say(field: AsWeighed): void {
    const now = fieldView(field, this.facts.now(), this.facts.words());
    this.announcer.announce(
      this.translated('A11Y.CELL_VALUE', {
        label: this.translated(now.label),
        value: `${now.text} ${now.unitSaid}`,
      }),
    );
  }
}
