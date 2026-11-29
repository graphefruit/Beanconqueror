import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBackButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCol,
  IonContent,
  IonGrid,
  IonHeader,
  IonInput,
  IonItem,
  IonRow,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { PreventCharacterDirective } from '../../../directive/prevent-character.directive';
import { RemoveEmptyNumberDirective } from '../../../directive/remove-empty-number.directive';
import {
  germanHardness,
  MineralContent,
  totalHardness,
} from './water-hardness';

@Component({
  selector: 'helper-water-hardness',
  templateUrl: './helper-water-hardness.component.html',
  styleUrls: ['./helper-water-hardness.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    PreventCharacterDirective,
    RemoveEmptyNumberDirective,
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    IonGrid,
    IonRow,
    IonCol,
    IonCard,
    IonCardHeader,
    IonCardContent,
    IonItem,
    IonInput,
    HeaderComponent,
  ],
})
export class HelperWaterHardnessComponent {
  public readonly calcium = signal<MineralContent>(0);
  public readonly magnesium = signal<MineralContent>(0);

  public readonly germanHardness = computed(() =>
    germanHardness(this.calcium(), this.magnesium()),
  );
  public readonly totalHardness = computed(() =>
    totalHardness(this.calcium(), this.magnesium()),
  );
}
