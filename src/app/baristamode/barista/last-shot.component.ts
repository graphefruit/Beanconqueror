import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import {
  IonButton,
  IonCard,
  IonCardHeader,
  IonChip,
  IonCol,
  IonGrid,
  IonIcon,
  IonItem,
  IonRow,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  beakerOutline,
  chevronCollapseOutline,
  chevronExpandOutline,
  timerOutline,
  waterOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import type { LiveSeriesState } from '../../../components/brews/brew-brewing-graph/live-series-state';
import { sanremoShotKey } from '../../../stores/brews/sanremo-brew-rules';
import type { LastShot } from './barista-shot';

/** What the shot before was, and the button that shows the graph of the next one. */
@Component({
  selector: 'app-last-shot',
  templateUrl: './last-shot.component.html',
  styleUrls: ['./last-shot.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonButton,
    IonCard,
    IonCardHeader,
    IonChip,
    IonCol,
    IonGrid,
    IonIcon,
    IonItem,
    IonRow,
  ],
})
export class LastShotComponent {
  /** Undefined before the first one. */
  public readonly shot = input<LastShot>();
  /** The curves of the graph, for their colours. */
  public readonly curves = input<Partial<LiveSeriesState>>({});
  public readonly graphShown = input.required<boolean>();
  public readonly graphToggled = output<void>();

  protected readonly program = computed(() =>
    sanremoShotKey(this.shot()?.program),
  );

  constructor() {
    addIcons({
      beakerOutline,
      chevronCollapseOutline,
      chevronExpandOutline,
      timerOutline,
      waterOutline,
    });
  }
}
