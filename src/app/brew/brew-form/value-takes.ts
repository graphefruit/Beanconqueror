import { ElementRef, inject, Injectable } from '@angular/core';

import { STEPPER_VALUE_KEY } from '../../../components/ui/stepper/stepper.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { appText } from '../../../services/i18n/app-language';
import { UIToast } from '../../../services/uiToast';
import type { BeanPartWeight } from '../../../stores/brews/brew-bean-form-rules';
import { beanPartsOfBrew } from '../../../stores/brews/brew-bean-rules';
import type { DraftField } from '../../../stores/brews/brew-draft';
import type { FieldTool } from '../../../stores/brews/brew-fields';
import type { FieldView } from '../../../stores/brews/field-view';
import {
  beanWeightView,
  fieldView,
} from '../../../stores/brews/field-view-rules';
import type { GrindStep } from '../../../stores/brews/grind-step-rules';
import { NO_VALUE } from '../../../stores/core/number-text';
import { roundedNumber } from '../../../stores/core/rounded-number';
import {
  beverageFromScale,
  type BeverageNote,
} from '../../../stores/vessels/vessel-choice-rules';
import { BeanWeighing } from './bean-weighing';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormFacts } from './brew-form-facts';
import { BREW_SESSION } from './brew-form-session';
import { FieldAnswers } from './field-answers';
import { formFoot } from './form-foot';
import { saidGrind } from './plate/grind-view-rules';
import { RefractometerReader } from './refractometer-reader';
import { TakenValueSpeech } from './taken-value-speech';
import type { ToldAs } from './told';

/** The weights that go in as they lie on the scale, with nothing to take off. */
const AS_WEIGHED = ['grind_weight', 'bean_weight_in', 'brew_quantity'] as const;

type AsWeighed = (typeof AS_WEIGHED)[number];
type Calculated = 'brew_beverage_quantity' | 'tds';

function isOfBean(field: DraftField): field is BeanPartWeight {
  return field === 'grind_weight' || field === 'bean_weight_in';
}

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

/**
 * Values that come from somewhere else than the keyboard: a device, what the app knows, or a step
 * from the one that is there. Each is said, as the focus stays on the key that was tapped.
 */
@Injectable()
export class ValueTakes {
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly brew = inject(BrewEntryState);
  private readonly editor = inject(BrewEntryEditor);
  private readonly facts = inject(BrewFormFacts);
  private readonly session = inject(BREW_SESSION);
  private readonly refractometer = inject(RefractometerReader);
  private readonly answers = inject(FieldAnswers);
  private readonly weighing = inject(BeanWeighing);
  private readonly speech = inject(TakenValueSpeech);
  private readonly announcer = inject(Announcer);
  private readonly toast = inject(UIToast);
  private readonly names = inject(BrewBeanNames);
  private readonly translated = appText();
  /** The brew that the refractometer was asked for last. */
  private askedFor: string | undefined;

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
        this.sayGrind();
        return;
      case 'scale':
        this.weigh(field, bean);
        return;
      case 'refractometer':
        void this.askRefractometer();
        return;
    }
  }

  /** A grind size finer or coarser. */
  public step(by: GrindStep): void {
    this.editor.step(by);
    this.sayGrind();
  }

  /** What was worked out in a sheet. */
  public takeOver(field: Calculated, value: number): void {
    this.speech.say(this.bring(field, value, 'own'));
  }

  /** While a key is held down the next one comes before the last one was said. */
  private sayGrind(): void {
    const { grind_size } = this.facts.now().shown.values;
    const grind = saidGrind(grind_size, this.facts.words());
    this.announcer.announce(
      this.translated('BREW_GRIND.SAY', { grind }),
      'polite',
      STEPPER_VALUE_KEY,
    );
  }

  /** With nothing on the scale nothing changes: only somebody who types makes a 0. */
  private weigh(field: DraftField, bean?: number): void {
    const { onScale } = this.session.readings.latest();
    if (!(onScale > 0)) {
      this.sayNothing(field, onScale, bean);
    } else if (isOfBean(field)) {
      this.weighBean(field, bean, onScale);
    } else if (isAsWeighed(field)) {
      this.speech.sayWeight(this.bring(field, onScale, 'measured'));
    } else if (field === 'brew_beverage_quantity') {
      this.weighBeverage(onScale);
    }
  }

  /** Of several beans each gets what came since the one before, and says how that was counted. */
  private weighBean(
    field: BeanPartWeight,
    at: number | undefined,
    onScale: number,
  ): void {
    const parts = beanPartsOfBrew(this.brew.entry().draft.values);
    const isAlone = at === undefined;
    const { bean } = parts[at ?? 0];
    const { grams, note, reading, minus } = this.weighing.take(
      field,
      bean,
      isAlone,
      onScale,
    );
    if (isAlone) {
      this.speech.sayWeight(this.bring(field, grams ?? onScale, 'measured'));
      return;
    }
    const words =
      note &&
      this.translated(`BREW_BEAN_PART_SCALE_${note}`, {
        reading: this.names.grams(reading),
        minus: this.names.grams(minus),
      });
    if (grams !== undefined) {
      this.editor.weighBean(at, field, grams);
      this.answers.hasTaken(field, at);
    }
    const view = beanWeightView(
      field,
      at,
      this.facts.now(),
      this.facts.words(),
    );
    this.answers.remark(
      field,
      words ? { number: view.number, note: words } : undefined,
      at,
    );
    if (grams === undefined) {
      this.announcer.announce(words);
    } else {
      this.speech.sayWeight(view, words);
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

  private sayNothing(
    field: DraftField,
    onScale: number | undefined,
    bean?: number,
  ): void {
    if (onScale === undefined) {
      this.answers.hasNothing(field, NO_VALUE, bean);
      this.announcer.announce(this.translated('BREW_PLATE.NO_WEIGHT'));
      return;
    }
    // Whole grams say enough, but no "-0 g".
    const reading = this.names.grams(Math.round(onScale) || 0);
    this.answers.hasNothing(field, reading, bean);
    this.announcer.announce(
      this.translated('BREW_PLATE.NOTHING_TAKEN', { reading }),
    );
  }

  private async askRefractometer(): Promise<void> {
    if (this.refractometer.isReading() || !this.has('tds', 'refractometer')) {
      return;
    }
    this.answers.remark('tds', undefined);
    this.announcer.announce(this.translated('BREW_AMOUNT.READS_SAID'));
    this.askedFor = this.brew.entry().uuid;
    if ((await this.refractometer.ask()) || !this.isOfAsked()) {
      return;
    }
    const hint = this.translated('BREW_AMOUNT.NO_ANSWER');
    this.answers.remark('tds', { number: this.viewOf('tds').number, hint });
    this.announcer.announce(hint);
  }

  /** Not once another brew was begun in the form meanwhile. */
  private isOfAsked(): boolean {
    return this.brew.entry().uuid === this.askedFor;
  }

  /** What is measured while the brew has no place for it is another coffee. */
  private measured(tds: number): void {
    const isAsked = this.refractometer.isReading();
    if ((isAsked && !this.isOfAsked()) || !this.has('tds', 'refractometer')) {
      return;
    }
    this.speech.say(this.bring('tds', tds, 'measured'));
    if (!isAsked) {
      void this.toast.showInfoToast('REFRACTOMETER.READ_END', true, undefined, {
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
