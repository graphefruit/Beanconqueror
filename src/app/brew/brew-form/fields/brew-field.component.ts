import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import {
  BREW_FIELDS,
  type BrewField,
} from '../../../../stores/brews/brew-fields';
import type { FieldView } from '../../../../stores/brews/field-view';
import type { Told } from '../told';
import { FieldAmountComponent, hasToolKeys } from './field-amount.component';
import { FieldCellComponent } from './field-cell.component';
import { FieldChoiceComponent } from './field-choice.component';
import { FieldClockComponent } from './field-clock.component';

type Part = 'amount' | 'choice' | 'clock' | 'cell';

/** What takes more than typing or reading; any other field is the box alone. */
const PARTS: Readonly<Partial<Record<BrewField['kind'], Part>>> = {
  choice: 'choice',
  choices: 'choice',
  moment: 'choice',
  clock: 'clock',
  amount: 'amount',
};

/** One field of a brew in a card, by its kind. */
@Component({
  selector: 'app-brew-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldAmountComponent,
    FieldCellComponent,
    FieldChoiceComponent,
    FieldClockComponent,
  ],
  template: `
    @switch (part()) {
      @case ('amount') {
        <app-field-amount [view]="view()" (told)="told.emit($event)" />
      }
      @case ('choice') {
        <app-field-choice [view]="view()" (told)="told.emit($event)" />
      }
      @case ('clock') {
        <app-field-clock [view]="view()" (told)="told.emit($event)" />
      }
      @default {
        <app-field-cell [view]="view()" (told)="told.emit($event)" />
      }
    }
  `,
  styles: ':host { display: contents; }',
})
export class BrewFieldComponent {
  public readonly view = input.required<FieldView>();
  public readonly told = output<Told>();

  protected readonly part = computed<Part>(() => {
    const { key } = this.view();
    const part = PARTS[BREW_FIELDS[key].kind];
    return part ?? (hasToolKeys(key) ? 'amount' : 'cell');
  });
}
