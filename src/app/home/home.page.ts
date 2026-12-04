import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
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

import { NavRailComponent } from '../../components/nav-rail/nav-rail.component';
import { BeanStore } from '../../stores/beans/bean.store';
import { hasActive } from '../../stores/brews/brew-overview-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { homeNavItems, HomeTab } from './home-nav';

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
    NavRailComponent,
  ],
})
export class HomePage {
  private readonly beans = inject(BeanStore).entries;
  private readonly preparations = inject(PreparationStore).entries;
  private readonly mills = inject(MillStore).entries;
  private readonly tabs = viewChild(IonTabs);

  public readonly navItems = computed(() =>
    homeNavItems({
      beansExist: hasActive(this.beans()),
      preparationsExist: hasActive(this.preparations()),
      millsExist: hasActive(this.mills()),
    }),
  );
  public readonly selectedTab = signal<string | undefined>(undefined);

  constructor() {
    addIcons({ personOutline });
  }

  /** The rail switches sections through the tabs, so each keeps its stack as with the tab bar. */
  public selectTab(tab: HomeTab): void {
    void this.tabs()?.select(tab);
  }
}

export default HomePage;
