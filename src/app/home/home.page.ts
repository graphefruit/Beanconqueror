import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  IonBadge,
  IonIcon,
  IonLabel,
  IonTabBar,
  IonTabButton,
  IonTabs,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { personOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import { fromEvent, merge } from 'rxjs';

import {
  ANDROID_TEXT_ZOOM_EVENT,
  measureTextScale,
} from '../../classes/angular/text-scale';
import { NavRailComponent } from '../../components/nav-rail/nav-rail.component';
import { BeanStore } from '../../stores/beans/bean.store';
import { hasActive } from '../../stores/brews/brew-overview-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { tabBarIconsOnly } from '../../stores/settings/display-rules';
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

  /** At a large text size; the labels then stay for screen readers only. */
  public readonly iconsOnly = signal(false);

  constructor() {
    addIcons({ personOutline });
    const document = inject(DOCUMENT);
    const measure = () =>
      this.iconsOnly.set(tabBarIconsOnly(measureTextScale(document)));
    measure();
    // The text size is changed in the system settings, outside the app, or
    // passed on by Android while the app stays open.
    merge(
      inject(Platform).resume,
      fromEvent(window, 'resize'),
      fromEvent(window, ANDROID_TEXT_ZOOM_EVENT),
    )
      .pipe(takeUntilDestroyed())
      .subscribe(measure);
  }

  /** The rail switches sections through the tabs, so each keeps its stack as with the tab bar. */
  public selectTab(tab: HomeTab): void {
    void this.tabs()?.select(tab);
  }
}

export default HomePage;
