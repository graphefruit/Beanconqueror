import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { Told } from '../told';
import { PlateValueComponent } from './plate-value.component';
import type { RecipeView } from './recipe-view';

/** Dose, ratio, what it leads to and the temperature, each typed where it stands. */
@Component({
  selector: 'app-recipe-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PlateValueComponent],
  template: `
    @if (recipe().dose; as dose) {
      <app-plate-value
        [view]="dose"
        [size]="size()"
        (told)="told.emit($event)"
      />
    }
    {{ recipe().ratio?.shown }}
    @if (recipe().target; as target) {
      <app-plate-value
        [view]="target"
        [size]="size()"
        (told)="told.emit($event)"
      />
    }
    @if (recipe().beside; as beside) {
      <app-plate-value
        [view]="beside"
        [size]="size()"
        (told)="told.emit($event)"
      />
    }
  `,
})
export class RecipeRowComponent {
  public readonly recipe = input.required<RecipeView>();
  public readonly size = input<'recipe' | 'large'>('recipe');
  public readonly told = output<Told>();
}
