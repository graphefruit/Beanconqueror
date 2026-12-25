import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import type { FieldView } from '../../../../stores/brews/field-view';
import { BrewFieldComponent } from '../fields/brew-field.component';
import type { Told } from '../told';

/** The heading of a card and its fields. */
@Component({
  selector: 'app-fields-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewFieldComponent, TranslatePipe],
  template: `
    @if (title(); as title) {
      <h2>{{ title | translate }}</h2>
    }
    @for (view of views(); track view.key) {
      <p><app-brew-field [view]="view" (told)="told.emit($event)" /></p>
    }
  `,
})
export class FieldsCardComponent {
  /** The key of its heading; '' for a card without one. */
  public readonly title = input('');
  public readonly icon = input('');
  public readonly views = input.required<readonly FieldView[]>();
  public readonly told = output<Told>();
}
