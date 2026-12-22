import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { BarTitleComponent } from '../../../components/ui/bar-title/bar-title.component';
import { ListHeadComponent } from '../../../components/ui/list-head/list-head.component';
import { GROUP_LABEL_KEYS } from '../../../stores/settings/settings-registry';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { focusOnEnter } from '../../settings/group/focus-on-enter';
import { scrollLock } from '../../settings/group/scroll-lock';
import {
  DEVICE_PAGE_TITLES,
  DeviceContentComponent,
} from './device-content.component';
import {
  DevicePage,
  devicePageTitle,
  DEVICES_PATH,
  SCALE_SETUP_PAGES,
} from './devices';

/**
 * A page below the devices group; the route data names which. Its head names
 * where Back leads ("‹ Devices") above the large title of the page, which
 * moves into the bar once it has scrolled away. With `?focus=<setting id>`
 * that control takes focus once the page is in.
 */
@Component({
  selector: 'app-device-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    BarTitleComponent,
    ListHeadComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    DeviceContentComponent,
  ],
  template: `
    @let pageTitle = title() | translate;
    <ion-header>
      <app-header class="bq-list-bar" singleLine title="">
        <ng-container ngProjectAs="[header-slot=start]">
          <ion-back-button
            class="bq-backlink"
            icon="chevron-back-outline"
            [text]="backTo ? (backTo | translate) : ''"
            [attr.aria-label]="
              backTo
                ? ('LIST_HEAD_BACK_TO'
                  | translate: { name: backTo | translate })
                : ('BACK' | translate)
            "
            [defaultHref]="backHref"
          />
          <app-bar-title [title]="pageTitle" titleId="device-page-title" />
        </ng-container>
      </app-header>
    </ion-header>
    <ion-content
      [scrollEvents]="true"
      (ionScrollStart)="scroll.start()"
      (ionScrollEnd)="scroll.end()"
    >
      <app-list-head
        [title]="pageTitle"
        titleId="device-page-title"
        searchName=""
        [searchable]="false"
      />
      <app-device-content [page]="page" [scrolling]="scroll.scrolling()" />
    </ion-content>
  `,
})
export class DevicePageComponent {
  private readonly route = inject(ActivatedRoute).snapshot;
  protected readonly page = this.route.data.page as DevicePage;
  private readonly settings = inject(SettingsStore).settings;
  /** A key, or the name of the scale of a page of one scale. */
  protected readonly title = computed(() =>
    devicePageTitle(this.page, this.settings(), DEVICE_PAGE_TITLES),
  );
  /** A page of one scale goes back to the scale page. */
  private readonly ofOneScale = SCALE_SETUP_PAGES.includes(this.page);
  protected readonly backHref = this.ofOneScale
    ? `${DEVICES_PATH}/waage`
    : DEVICES_PATH;
  /**
   * The title of the page Back leads to. Opened with a setting to focus, from
   * the search of the hub or another page, Back returns there: no name.
   */
  protected readonly backTo = this.route.queryParamMap.has('focus')
    ? ''
    : this.ofOneScale
      ? DEVICE_PAGE_TITLES.waage
      : GROUP_LABEL_KEYS.geraete;

  protected readonly scroll = scrollLock();
  private readonly focusTarget = focusOnEnter();

  public constructor() {
    addIcons({ chevronBackOutline });
  }

  public async ionViewDidEnter(): Promise<void> {
    await this.focusTarget();
  }
}

export default DevicePageComponent;
