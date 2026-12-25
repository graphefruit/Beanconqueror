import { ElementRef, inject, Injectable } from '@angular/core';

import { Announcer } from '../../../services/a11y/announcer.service';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { appText } from '../../../services/i18n/app-language';
import { UIToast } from '../../../services/uiToast';
import type { DraftField } from '../../../stores/brews/brew-draft';
import type { FieldTool } from '../../../stores/brews/brew-fields';
import type { FieldView } from '../../../stores/brews/field-view';
import { fieldView } from '../../../stores/brews/field-view-rules';
import { NO_VALUE } from '../../../stores/core/number-text';
import { roundedNumber } from '../../../stores/core/rounded-number';
import {
  beverageFromScale,
  type BeverageNote,
} from '../../../stores/vessels/vessel-choice-rules';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewFormFacts } from './brew-form-facts';
import { BREW_SESSION } from './brew-form-session';
import { FieldAnswers } from './field-answers';
import { formFoot } from './form-foot';
import { RefractometerReader } from './refractometer-reader';
import { TakenValueSpeech } from './taken-value-speech';
import type { ToldAs } from './told';

/** The weights that go in as they lie on the scale, with nothing to take off. */
const AS_WEIGHED = ['grind_weight', 'bean_weight_in', 'brew_quantity'] as const;

type AsWeighed = (typeof AS_WEIGHED)[number];
type Calculated = 'brew_beverage_quantity' | 'tds';

function isAsWeighed(field: DraftField): field is AsWeighed {
  return (AS_WEIGHED as readonly DraftField[]).includes(field);
}

/** What became of the vessel below the beverage. */
const VESSEL_NOTES: Readonly<Record<Exclude<BeverageNote, undefined>, string>> =
  {
    subtracted: 'VESSEL.BEV_SUBTRACTED',
    tared_start: 'VESSEL.BEV_TARED_START',
    tared: 'VESSEL.BEV_TARED',
  };

/** Values that come from somewhere else than the keyboard: a device, or what the app knows. */
@Injectable()
export class ValueTakes {
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly editor = inject(BrewEntryEditor);
  private readonly facts = inject(BrewFormFacts);
  private readonly session = inject(BREW_SESSION);
  private readonly refractometer = inject(RefractometerReader);
  private readonly answers = inject(FieldAnswers);
  private readonly speech = inject(TakenValueSpeech);
  private readonly announcer = inject(Announcer);
  private readonly toast = inject(UIToast);
  private readonly names = inject(BrewBeanNames);
  private readonly translated = appText();

  constructor() {
    this.refractometer.readings$.subscribe((tds) => this.measured(tds));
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
        // What several beans have left on the scale is not taken off yet.
        if (bean === undefined) {
          this.weigh(field);
        }
        return;
      case 'refractometer':
        void this.askRefractometer();
        return;
    }
  }

  /** What was worked out in a sheet. */
  public takeOver(field: Calculated, value: number): void {
    this.speech.say(this.bring(field, value, 'own'));
  }

  /** With nothing on the scale nothing changes: only somebody who types makes a 0. */
  private weigh(field: DraftField): void {
    const { onScale } = this.session.readings.latest();
    if (!(onScale > 0)) {
      this.sayNothing(field, onScale);
    } else if (isAsWeighed(field)) {
      this.speech.sayWeight(this.bring(field, onScale, 'measured'));
    } else if (field === 'brew_beverage_quantity') {
      this.weighBeverage(onScale);
    }
  }

  /** Less its vessel, unless the scale was tared with that on it. */
  private weighBeverage(onScale: number): void {
    const { vesselWeight } = this.facts.now();
    const { quantity, note } = beverageFromScale(
      onScale,
      vesselWeight,
      this.session.taredWithLoad(),
    );
    const words =
      note &&
      this.translated(VESSEL_NOTES[note], {
        value: this.names.grams(vesselWeight),
      });
    const grams = roundedNumber(quantity, 2);
    this.speech.say(
      this.bring('brew_beverage_quantity', grams, 'measured', words),
      words,
    );
  }

  private sayNothing(field: DraftField, onScale: number | undefined): void {
    if (onScale === undefined) {
      this.answers.hasNothing(field, NO_VALUE);
      this.announcer.announce(this.translated('BREW_PLATE.NO_WEIGHT'));
      return;
    }
    // Whole grams say enough, but no "-0 g".
    const reading = this.names.grams(Math.round(onScale) || 0);
    this.answers.hasNothing(field, reading);
    this.announcer.announce(
      this.translated('BREW_PLATE.NOTHING_TAKEN', { reading }),
    );
  }

  private async askRefractometer(): Promise<void> {
    if (this.refractometer.isReading() || !this.has('tds', 'refractometer')) {
      return;
    }
    this.answers.remark('tds', undefined);
    if (await this.refractometer.ask()) {
      return;
    }
    const hint = this.translated('BREW_AMOUNT.NO_ANSWER');
    this.answers.remark('tds', { number: this.viewOf('tds').number, hint });
    this.announcer.announce(hint);
  }

  /** What is measured while the brew has no place for it is another coffee. */
  private measured(tds: number): void {
    const isAsked = this.refractometer.isReading();
    if (!this.has('tds', 'refractometer')) {
      return;
    }
    this.speech.say(this.bring('tds', tds, 'measured'));
    if (!isAsked) {
      void this.toast.showInfoToastBottom('REFRACTOMETER.READ_END', {
        above: formFoot(this.page),
      });
    }
  }

  private has(field: DraftField, tool: FieldTool): boolean {
    return (
      this.facts.now().fields.includes(field) &&
      this.viewOf(field).tools.includes(tool)
    );
  }

  /** Puts a value in, and gives what stands there then. */
  private bring(
    field: AsWeighed | Calculated,
    value: number,
    by: 'own' | 'measured',
    note?: string,
  ): FieldView {
    this.editor.put(field, { [field]: value }, by);
    this.answers.hasTaken(field);
    const view = this.viewOf(field);
    this.answers.remark(
      field,
      note ? { number: view.number, note } : undefined,
    );
    return view;
  }

  private viewOf(field: DraftField): FieldView {
    return fieldView(field, this.facts.now(), this.facts.words());
  }
}
