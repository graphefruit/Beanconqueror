import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { BeanLine } from '../../../../stores/brews/bean-line-rules';
import type { FieldView } from '../../../../stores/brews/field-view';
import type { Told } from '../told';
import type { ChosenView } from './chosen-view';
import { RecipeRowComponent } from './recipe-row.component';
import type { RecipeView } from './recipe-view';

/** The dark head of the form once the shot is over: what has come of it. */
@Component({
  selector: 'app-result-plate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RecipeRowComponent],
  template: `
    @for (bean of beans(); track $index) {
      {{ bean.name }}
    }
    {{ method().name }} · {{ mill()?.name }}
    <app-recipe-row
      size="large"
      [recipe]="recipe()"
      (told)="told.emit($event)"
    />
    {{ time()?.text }}
  `,
})
export class ResultPlateComponent {
  public readonly beans = input.required<readonly BeanLine[]>();
  public readonly method = input.required<ChosenView>();
  /** Left out where the brew has no such field. */
  public readonly mill = input<ChosenView>();
  public readonly recipe = input.required<RecipeView>();
  /** Left out where the brew has no field for it. */
  public readonly time = input<FieldView>();
  public readonly told = output<Told>();
}
