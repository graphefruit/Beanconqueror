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

import { NavRailComponent } from '../../components/nav-rail/nav-rail.component';
import { BeanStore } from '../../stores/beans/bean.store';
import { hasActive } from '../../stores/brews/brew-overview-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { tabBarIconsOnly } from '../../stores/settings/display-rules';
import { homeNavItems, HomeTab } from './home-nav';

/**
 * The user's text size as a share of 16px: what 1rem measures. Measured rather
 * than read from the root's computed font size, because Android's text size
 * scales the rendered text without changing that value.
 */
function textScale(document: Document): number {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:absolute;visibility:hidden;font-size:1rem;width:1em;height:0';
  document.body.appendChild(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width / 16;
}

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
      this.iconsOnly.set(tabBarIconsOnly(textScale(document)));
    measure();
    // The text size is changed in the system settings, outside the app; a
    // web view that follows it at once also lays out again.
    merge(inject(Platform).resume, fromEvent(window, 'resize'))
      .pipe(takeUntilDestroyed())
      .subscribe(measure);
  }

  /** The rail switches sections through the tabs, so each keeps its stack as with the tab bar. */
  public selectTab(tab: HomeTab): void {
    void this.tabs()?.select(tab);
  }
}

export default HomePage;
