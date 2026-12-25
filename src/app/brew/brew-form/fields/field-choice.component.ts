import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import type { FieldView } from '../../../../stores/brews/field-view';
import type { Told } from '../told';

/** What is chosen in a sheet, with its name. */
@Component({
  selector: 'app-field-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `{{ view().label | translate }}: {{ view().text || '–' }}`,
})
export class FieldChoiceComponent {
  public readonly view = input.required<FieldView>();
  public readonly told = output<Told>();
}
