import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  viewChild,
} from '@angular/core';

import type { Told } from '../told';
import { BrewStripComponent } from './brew-strip.component';
import type { ChosenView } from './chosen-view';
import { GrindRowComponent } from './grind-row.component';
import type { GrindView } from './grind-view';
import { hasBox } from './plate-number-rules';
import { RecipeRowComponent } from './recipe-row.component';
import type { RecipeView } from './recipe-view';
import type { StripBean } from './strip-rules';

/** The dark head of the form until the shot is over: what is brewed, how fine and how much. */
@Component({
  selector: 'app-brew-plate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewStripComponent, GrindRowComponent, RecipeRowComponent],
  host: { class: 'bq-on-head' },
  templateUrl: './brew-plate.component.html',
  styleUrl: './brew-plate.component.scss',
})
export class BrewPlateComponent {
  public readonly beans = input.required<readonly StripBean[]>();
  public readonly method = input.required<ChosenView>();
  /** Left out where the brew has no such field. */
  public readonly mill = input<ChosenView>();
  /** Left out where the brew has no such field, or where it stands somewhere else. */
  public readonly grind = input<GrindView>();
  public readonly recipe = input.required<RecipeView>();
  /** From the tap on "Start" until the shot is over. */
  public readonly locked = input(false, { transform: booleanAttribute });
  public readonly told = output<Told>();

  private readonly row = viewChild.required(RecipeRowComponent);
  protected readonly isBoxed = computed(() => hasBox(this.recipe()));

  /** How much of the way to the target the shot has gone, see `RecipeRowComponent.fill()`. */
  public fill(share: number): void {
    this.row().fill(share);
  }
}
