import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCol,
  IonGrid,
  IonInput,
  IonItem,
  IonRow,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { PreventCharacterDirective } from '../../directive/prevent-character.directive';
import { RemoveEmptyNumberDirective } from '../../directive/remove-empty-number.directive';

@Component({
  selector: 'brew-ratio-card',
  templateUrl: './brew-ratio-card.component.html',
  styleUrls: ['./brew-ratio-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    PreventCharacterDirective,
    RemoveEmptyNumberDirective,
    TranslatePipe,
    IonGrid,
    IonRow,
    IonCol,
    IonCard,
    IonCardHeader,
    IonCardContent,
    IonItem,
    IonInput,
  ],
})
export class BrewRatioCardComponent {
  /** The weights of the brew form, to start with; the page starts empty. */
  public readonly water = input<number>(0);
  public readonly groundCoffee = input<number>(0);

  // The fields hold what was typed, as text.
  protected readonly waterValue = linkedSignal<number | string>(() =>
    this.water() > 0 ? this.water() : 0,
  );
  protected readonly groundCoffeeValue = linkedSignal<number | string>(() =>
    this.groundCoffee() > 0 ? this.groundCoffee() : 0,
  );

  protected readonly ratio = computed(() => {
    const water = Number(this.waterValue());
    const groundCoffee = Number(this.groundCoffeeValue());
    return water > 0 && groundCoffee > 0
      ? `1 / ${(water / groundCoffee).toFixed(2)}`
      : '1 / ?';
  });
}
