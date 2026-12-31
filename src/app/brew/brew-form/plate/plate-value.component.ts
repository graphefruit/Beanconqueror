import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import {
  DigitRollComponent,
  type DigitStep,
} from '../../../../components/ui/digit-roll/digit-roll.component';
import { SelectOnFocusDirective } from '../../../../components/ui/select-on-focus/select-on-focus.directive';
import { isGrindInWords } from '../../../../stores/brews/grind-step-rules';
import { NO_VALUE } from '../../../../stores/core/number-text';
import type { Told } from '../told';
import {
  isMissing,
  stepBetween,
  type StandingNumber,
} from './plate-number-rules';
import type { PlateNumber } from './recipe-view';

let nextId = 0;

/**
 * A number on the plate, typed where it stands: as wide as its digits, its unit behind it and its
 * name below, or a box as long as it is missing. Both are one field, so what is typed into the
 * box stays there as it becomes the number.
 *
 * It tells what was typed as it is left and not with each key, or a stop at 44 g would be one at
 * 4 g for a moment.
 */
@Component({
  selector: 'app-plate-value',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DigitRollComponent, IonIcon, SelectOnFocusDirective, TranslatePipe],
  templateUrl: './plate-value.component.html',
  styleUrls: ['./plate-value.component.scss', './plate-value-box.scss'],
  host: {
    '[class.box]': 'isBox()',
    '[class.large]': 'size() === "large"',
    '[class.sentence]': 'isSentence()',
  },
})
export class PlateValueComponent {
  public readonly view = input.required<PlateNumber>();
  /** 'large' where it leads its row; how large says its place (`--bq-plate-figure`). */
  public readonly size = input<'recipe' | 'large'>('recipe');
  /** A box also with a number in it. */
  public readonly boxed = input(false, { transform: booleanAttribute });
  /** Its digits roll as another place steps it. */
  public readonly rolls = input(false, { transform: booleanAttribute });
  /** Id of the field, for a label elsewhere. */
  public readonly controlId = input('');
  /** Id of a text elsewhere that says more of it. */
  public readonly describedBy = input('');
  public readonly told = output<Told>();

  protected readonly none = NO_VALUE;
  private readonly ownId = `plate-value-${nextId++}`;
  protected readonly id = computed(() => this.controlId() || this.ownId);
  protected readonly noteId = `${this.ownId}-note`;
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  /** What stands in the field while somebody types; null at any other time. */
  protected readonly typed = signal<string | null>(null);
  protected readonly shown = computed(() => this.typed() ?? this.view().text);
  protected readonly isOpen = computed(() => this.view().state === 'open');
  protected readonly isBox = computed(
    () => (this.boxed() && this.isOpen()) || isMissing(this.view()),
  );
  /** Somebody writes a sentence where a number has stood. */
  protected readonly isSentence = computed(
    () => !!this.view().inWords && isGrindInWords(this.shown()),
  );
  /** Behind the number, but not where it stands below it. */
  protected readonly unit = computed(() =>
    this.shown() === '' || this.isSentence() || this.view().isNamedByUnit
      ? undefined
      : this.view().unit,
  );
  protected readonly describedFrom = computed(
    () =>
      [this.describedBy(), this.view().fresh ? this.noteId : '']
        .filter(Boolean)
        .join(' ') || null,
  );
  protected readonly step = linkedSignal<StandingNumber, DigitStep | null>({
    source: () => ({ ...this.view(), isTyped: this.typed() !== null }),
    computation: (now, previous) =>
      this.rolls() ? stepBetween(previous?.source, now) : null,
  });
  /** The scale has just handed it over, so it flashes; one that stood there first has done so. */
  protected readonly isTaken = linkedSignal<number | undefined, boolean>({
    source: () => this.view().taken,
    computation: (taken, before) => before !== undefined && taken !== undefined,
  });
  private readonly timesLeft = signal(0);

  public constructor() {
    // Also once the field is left, as "18,50" is the 18,5 that stood there before.
    afterRenderEffect(() => {
      this.timesLeft();
      const field = this.field()?.nativeElement;
      if (field && field.value !== this.shown()) {
        field.value = this.shown();
      }
    });
  }

  protected leave(): void {
    const typed = this.typed();
    const { field, text } = this.view();
    this.typed.set(null);
    this.timesLeft.update((times) => times + 1);
    if (typed !== null && typed !== text) {
      this.told.emit(
        field
          ? { do: 'enter', field, text: typed }
          : { do: 'target', text: typed },
      );
    }
  }

  protected take(): void {
    const { field } = this.view();
    this.told.emit({ do: 'take', field, from: 'scale' });
  }
}
