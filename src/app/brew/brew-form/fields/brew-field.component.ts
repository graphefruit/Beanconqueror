import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { BREW_FIELDS } from '../../../../stores/brews/brew-fields';
import type { FieldView } from '../../../../stores/brews/field-view';
import type { Told } from '../told';
import { FieldAmountComponent } from './field-amount.component';
import { FieldChoiceComponent } from './field-choice.component';
import { FieldClockComponent } from './field-clock.component';

/** One field of a brew in a card, by its kind. */
@Component({
  selector: 'app-brew-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldAmountComponent,
    FieldChoiceComponent,
    FieldClockComponent,
    TranslatePipe,
  ],
  template: `
    @switch (kind()) {
      @case ('clock') {
        <app-field-clock [view]="view()" (told)="told.emit($event)" />
      }
      @case ('amount') {
        <app-field-amount [view]="view()" (told)="told.emit($event)" />
      }
      @case ('choice') {
        <app-field-choice [view]="view()" (told)="told.emit($event)" />
      }
      @case ('choices') {
        <app-field-choice [view]="view()" (told)="told.emit($event)" />
      }
      @default {
        {{ view().label | translate }}: {{ view().text || '–' }}
        {{ view().text && view().unit }}
      }
    }
  `,
})
export class BrewFieldComponent {
  public readonly view = input.required<FieldView>();
  public readonly told = output<Told>();

  protected readonly kind = computed(() => BREW_FIELDS[this.view().key].kind);
}
