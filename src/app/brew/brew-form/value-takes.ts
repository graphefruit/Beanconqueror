import { inject, Injectable } from '@angular/core';

import { Announcer } from '../../../services/a11y/announcer.service';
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

function isAsWeighed(field: DraftField): field is AsWeighed {
  return (AS_WEIGHED as readonly DraftField[]).includes(field);
}

/** Values that come from somewhere else than the keyboard: a device, or what the app knows. */
@Injectable()
export class ValueTakes {
  private readonly editor = inject(BrewEntryEditor);
  private readonly facts = inject(BrewFormFacts);
  private readonly readings = inject(BREW_SESSION).readings;
  private readonly announcer = inject(Announcer);
  private readonly translated = appText();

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

  private weigh(field: AsWeighed): void {
    const { onScale } = this.readings.latest();
    if (onScale === undefined) {
      return;
    }
    this.editor.put(field, { [field]: Math.max(0, onScale) }, 'measured');
    const now = fieldView(field, this.facts.now(), this.facts.words());
    this.announcer.announce(
      this.translated('A11Y.CELL_VALUE', {
        label: this.translated(now.label),
        value: `${now.text} ${now.unitSaid}`,
      }),
    );
  }
}
