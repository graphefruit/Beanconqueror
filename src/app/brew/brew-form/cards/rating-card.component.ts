import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { FieldView } from '../../../../stores/brews/field-view';
import type { PhotoOwner } from '../../../../stores/photo-rules';
import { BrewFieldComponent } from '../fields/brew-field.component';
import type { Told } from '../told';

/** The scale of the ratings: up to `max`, in steps of `step`. */
export interface RatingScale {
  readonly max: number;
  readonly step: number;
}

/** How it tasted: rating, note, what the coffee was like, and the photos. */
@Component({
  selector: 'app-rating-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewFieldComponent],
  template: `
    @for (view of views(); track view.key) {
      <p><app-brew-field [view]="view" (told)="told.emit($event)" /></p>
    }
  `,
})
export class RatingCardComponent {
  public readonly views = input.required<readonly FieldView[]>();
  public readonly scale = input.required<RatingScale>();
  /** The one object that is changed in place, so say `photos` afterwards. */
  public readonly photos = input.required<PhotoOwner>();
  public readonly told = output<Told>();
}
