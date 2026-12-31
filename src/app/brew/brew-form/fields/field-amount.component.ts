import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { FieldView } from '../../../../stores/brews/field-view';
import type { Told } from '../told';
import { FieldCellComponent } from './field-cell.component';

/** An amount with its unit and what helps to work it out. */
@Component({
  selector: 'app-field-amount',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldCellComponent],
  template: `<app-field-cell [view]="view()" (told)="told.emit($event)" />`,
  styles: ':host { display: contents; }',
})
export class FieldAmountComponent {
  public readonly view = input.required<FieldView>();
  public readonly told = output<Told>();
}
