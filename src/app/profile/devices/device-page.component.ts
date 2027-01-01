import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { headBelowBar } from '../../../components/header/rolling-heads';
import { GROUP_LABEL_KEYS } from '../../../stores/settings/settings-registry';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { focusOnEnter } from '../../settings/group/focus-on-enter';
import { scrollLock } from '../../settings/group/scroll-lock';
import { DeviceContentComponent } from './device-content.component';
import { DeviceHeadComponent } from './device-head.component';
import {
  DevicePage,
  devicePageTitle,
  DEVICES_PATH,
  SCALE_SETUP_PAGES,
  SCALES_TITLE,
} from './devices';

/**
 * A page below the devices group; the route data names which. Back says
 * where it leads ("Back to Devices"). With `?focus=<setting id>`
 * that control takes focus once the page is in.
 */
@Component({
  selector: 'app-device-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    DeviceContentComponent,
  ],
  template: `
    <ion-header>
      <app-header
        [title]="title() | translate"
        titleId="device-page-title"
        [class.bq-head-goes-on]="head()?.rolled() === false"
        [rolled]="head()?.rolled()"
        [runningName]="head()?.block?.name() ?? ''"
        [runningState]="
          head()?.block?.isConnected() ? head()!.block.word() : ''
        "
        (runningPressed)="toTop()"
      >
        <ng-container ngProjectAs="[header-slot=start]">
          <ion-back-button
            icon="chevron-back-outline"
            [attr.aria-label]="
              backTo
                ? ('LIST_HEAD_BACK_TO'
                  | translate: { name: backTo | translate })
                : ('BACK' | translate)
            "
            [defaultHref]="backHref"
          />
        </ng-container>
      </app-header>
    </ion-header>
    <ion-content
      [scrollEvents]="true"
      (ionScrollStart)="scroll.start()"
      (ionScrollEnd)="scroll.end()"
    >
      <app-device-content [page]="page" [scrolling]="scroll.scrolling()" />
    </ion-content>
  `,
})
export class DevicePageComponent {
  private readonly route = inject(ActivatedRoute).snapshot;
  protected readonly page = this.route.data.page as DevicePage;
  private readonly settings = inject(SettingsStore).settings;
  protected readonly title = computed(() =>
    devicePageTitle(this.page, this.settings()),
  );
  /** The head of the device, which goes on below the bar; some pages have none. */
  protected readonly head = headBelowBar(DeviceHeadComponent);
  private readonly content = viewChild.required(IonContent);
  /** The page of one of two scales goes back to their list. */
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
      ? SCALES_TITLE
      : GROUP_LABEL_KEYS.geraete;

  protected readonly scroll = scrollLock();
  private readonly focusTarget = focusOnEnter();

  public constructor() {
    addIcons({ chevronBackOutline });
  }

  protected toTop(): void {
    void this.content().scrollToTop(300);
  }

  public async ionViewDidEnter(): Promise<void> {
    await this.focusTarget();
  }
}

export default DevicePageComponent;
