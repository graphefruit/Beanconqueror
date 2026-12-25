import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { BeanLine } from '../../../../stores/brews/bean-line-rules';
import type { Told } from '../told';
import { BrewStripComponent } from './brew-strip.component';
import type { ChosenView } from './chosen-view';
import { GrindRowComponent } from './grind-row.component';
import type { GrindView } from './grind-view';
import { RecipeRowComponent } from './recipe-row.component';
import type { RecipeView } from './recipe-view';

/** The dark head of the form until the shot is over: what is brewed, how fine and how much. */
@Component({
  selector: 'app-brew-plate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewStripComponent, GrindRowComponent, RecipeRowComponent],
  template: `
    <app-brew-strip
      [beans]="beans()"
      [method]="method()"
      [mill]="mill()"
      [locked]="locked()"
      (told)="told.emit($event)"
    />
    @if (grind(); as grind) {
      <app-grind-row [grind]="grind" (told)="told.emit($event)" />
    }
    <app-recipe-row [recipe]="recipe()" (told)="told.emit($event)" />
  `,
})
export class BrewPlateComponent {
  public readonly beans = input.required<readonly BeanLine[]>();
  public readonly method = input.required<ChosenView>();
  /** Left out where the brew has no such field. */
  public readonly mill = input<ChosenView>();
  /** Left out where the brew has no such field, or where it stands somewhere else. */
  public readonly grind = input<GrindView>();
  public readonly recipe = input.required<RecipeView>();
  /** From the tap on "Start" until the shot is over. */
  public readonly locked = input(false);
  public readonly told = output<Told>();
}
