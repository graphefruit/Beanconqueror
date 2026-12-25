import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import type { Told } from '../told';
import type { PlateNumber } from './recipe-view';

/** A number that is typed on the plate, or a box as long as it is missing. */
@Component({
  selector: 'app-plate-value',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `{{ view().label | translate }}: {{ view().text || '–' }}
    {{ view().text && view().unit }}`,
})
export class PlateValueComponent {
  public readonly view = input.required<PlateNumber>();
  public readonly size = input<'recipe' | 'large'>('recipe');
  public readonly boxed = input(false, { transform: booleanAttribute });
  public readonly rolls = input(false, { transform: booleanAttribute });
  public readonly controlId = input('');
  public readonly told = output<Told>();
}
