import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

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
 * A page below the devices group; the route data names which. With
 * `?focus=<setting id>` that control takes focus once the page is in.
 */
@Component({
  selector: 'app-device-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    DeviceContentComponent,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head">
        <ion-buttons slot="start">
          <ion-back-button
            icon="chevron-back-outline"
            [defaultHref]="backHref"
            [attr.aria-label]="'BACK' | translate"
          />
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{ title() | translate }}</span>
        </ion-title>
      </ion-toolbar>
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
  protected readonly page = inject(ActivatedRoute).snapshot.data
    .page as DevicePage;
  private readonly settings = inject(SettingsStore).settings;
  /** A key, or the name of the scale of a page of one scale. */
  protected readonly title = computed(() =>
    devicePageTitle(this.page, this.settings(), DEVICE_PAGE_TITLES),
  );
  /** A page of one scale goes back to the scale page. */
  protected readonly backHref = SCALE_SETUP_PAGES.includes(this.page)
    ? `${DEVICES_PATH}/waage`
    : DEVICES_PATH;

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
