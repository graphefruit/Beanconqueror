import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import type { FieldView } from '../../../../stores/brews/field-view';
import type { Told } from '../told';

/** An amount with its unit and what helps to work it out. */
@Component({
  selector: 'app-field-amount',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `{{ view().label | translate }}: {{ view().text || '–' }}`,
})
export class FieldAmountComponent {
  public readonly view = input.required<FieldView>();
  public readonly told = output<Told>();
}
