import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import {
  IonBadge,
  IonIcon,
  IonLabel,
  IonTabBar,
  IonTabButton,
  IonTabs,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { personOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BeanStore } from '../../stores/beans/bean.store';
import { hasActive } from '../../stores/brews/brew-overview-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  // The tab pages render inside this view through the tabs' router outlet;
  // OnPush here would stop change detection reaching the pages not yet moved.
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    TranslatePipe,
    IonTabs,
    IonTabBar,
    IonTabButton,
    IonIcon,
    IonLabel,
    IonBadge,
  ],
})
export class HomePage {
  private readonly beans = inject(BeanStore).entries;
  private readonly preparations = inject(PreparationStore).entries;
  private readonly mills = inject(MillStore).entries;

  public readonly beansExist = computed(() => hasActive(this.beans()));
  public readonly preparationsExist = computed(() =>
    hasActive(this.preparations()),
  );
  public readonly millsExist = computed(() => hasActive(this.mills()));

  constructor() {
    addIcons({ personOutline });
  }
}

export default HomePage;
