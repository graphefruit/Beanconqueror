import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import type { FieldView } from '../../../../stores/brews/field-view';
import type { Told } from '../told';

/** A time that its own clock can take: start, pause, back to nothing. */
@Component({
  selector: 'app-field-clock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `{{ view().label | translate }}: {{ view().text || '–' }}`,
})
export class FieldClockComponent {
  public readonly view = input.required<FieldView>();
  public readonly told = output<Told>();
}
