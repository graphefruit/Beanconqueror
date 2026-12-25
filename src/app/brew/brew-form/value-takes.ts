import { DestroyRef, inject, Injectable, signal } from '@angular/core';

import { Announcer } from '../../../services/a11y/announcer.service';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { appText } from '../../../services/i18n/app-language';
import type { DraftField } from '../../../stores/brews/brew-draft';
import { fieldView } from '../../../stores/brews/field-view-rules';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewFormFacts } from './brew-form-facts';
import { BREW_SESSION } from './brew-form-session';
import type { ToldAs } from './told';

/** The weights that go in as they lie on the scale, with nothing to take off. */
const AS_WEIGHED = ['grind_weight', 'bean_weight_in', 'brew_quantity'] as const;

type AsWeighed = (typeof AS_WEIGHED)[number];

interface EmptyScale {
  readonly field: AsWeighed;
  /** "0 g" */
  readonly shows: string;
}

function isAsWeighed(field: DraftField): field is AsWeighed {
  return (AS_WEIGHED as readonly DraftField[]).includes(field);
}

/** For so long a number says that there was nothing to take. */
const SAYS_SO_MS = 4000;

/** Values that come from somewhere else than the keyboard: a device, or what the app knows. */
@Injectable()
export class ValueTakes {
  private readonly editor = inject(BrewEntryEditor);
  private readonly facts = inject(BrewFormFacts);
  private readonly readings = inject(BREW_SESSION).readings;
  private readonly announcer = inject(Announcer);
  private readonly names = inject(BrewBeanNames);
  private readonly translated = appText();
  private readonly nothingTaken = signal<EmptyScale | undefined>(undefined);
  private pause: number | undefined;

  /** What the scale shows instead of a weight, for a moment after somebody wanted one. */
  public readonly emptyScale = this.nothingTaken.asReadonly();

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

  /** With nothing on the scale nothing changes: only somebody who types makes a 0. */
  private weigh(field: AsWeighed): void {
    const { onScale } = this.readings.latest();
    if (onScale === undefined) {
      return;
    }
    const isEmpty = onScale <= 0;
    // Whole grams say enough, but no "-0 g".
    const shows = this.names.grams(Math.round(onScale) || 0);
    this.note(isEmpty ? { field, shows } : undefined);
    if (!isEmpty) {
      this.editor.put(field, { [field]: onScale }, 'measured');
      this.say(field);
    }
  }

  private note(empty: EmptyScale | undefined): void {
    window.clearTimeout(this.pause);
    this.nothingTaken.set(empty);
    if (empty) {
      this.announcer.announce(
        this.translated('BREW_PLATE.NOTHING_TAKEN', { reading: empty.shows }),
      );
      this.pause = window.setTimeout(
        () => this.nothingTaken.set(undefined),
        SAYS_SO_MS,
      );
    }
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
