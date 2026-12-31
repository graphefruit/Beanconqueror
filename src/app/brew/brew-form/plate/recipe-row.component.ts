import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { RestBarComponent } from '../../../../components/ui/rest-bar/rest-bar.component';
import type { Told } from '../told';
import { digitsOf, isMissing } from './plate-number-rules';
import { PlateValueComponent } from './plate-value.component';
import type { RecipeView } from './recipe-view';

let nextId = 0;

/**
 * The recipe on the plate as its axis: what goes in, the way with the ratio over it, what it leads
 * to, and behind a line the temperature. A number that is missing is a box in its place. After the
 * shot the same row is `large`: the target is what has come of it then, and the time stands behind
 * the line.
 */
@Component({
  selector: 'app-recipe-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, PlateValueComponent, RestBarComponent, TranslatePipe],
  templateUrl: './recipe-row.component.html',
  styleUrls: ['./recipe-row.component.scss', './recipe-row-narrow.scss'],
  host: { '[class.large]': 'size() === "large"' },
})
export class RecipeRowComponent {
  public readonly recipe = input.required<RecipeView>();
  public readonly size = input<'recipe' | 'large'>('recipe');
  public readonly told = output<Told>();

  protected readonly targetId = `recipe-target-${nextId++}`;
  private readonly bar = viewChild(RestBarComponent, { read: ElementRef });
  protected readonly hasWay = computed(() => {
    const { grind, target } = this.recipe();
    return !grind && target !== undefined && !isMissing(target);
  });

  /** "112.8" instead of "36.4". */
  protected readonly isLong = computed(
    () => digitsOf(this.recipe().target) > 3,
  );
  /** Of dose and target, which share the row with whatever stands between and beside them. */
  protected readonly digits = computed(() => {
    const { dose, target } = this.recipe();
    return digitsOf(dose) + digitsOf(target) || 1;
  });

  public constructor() {
    addIcons({ chevronForwardOutline });
  }

  /**
   * How much of the way the shot has gone, 0 to 1: written straight into the bar, as a signal for
   * each reading of the scale would draw the plate anew.
   */
  public fill(share: number): void {
    const bar = this.bar()?.nativeElement as HTMLElement | undefined;
    bar?.style.setProperty('--bq-rest', String(+share.toFixed(3)));
  }
}
