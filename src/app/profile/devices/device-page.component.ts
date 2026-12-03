import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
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

import { TranslatePipe } from '@ngx-translate/core';

import { focusOnEnter } from '../../settings/group/focus-on-enter';
import {
  DEVICE_PAGE_TITLES,
  DeviceContentComponent,
} from './device-content.component';
import { DevicePage, DEVICES_PATH } from './devices';

/**
 * A page below the devices group; the route data names which. With
 * `?focus=<setting id>` that control takes focus once the page is in.
 */
@Component({
  selector: 'app-device-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
            icon="beanconqueror-back"
            [defaultHref]="backHref"
            [attr.aria-label]="'BACK' | translate"
          />
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{ title | translate }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content
      [scrollEvents]="true"
      (ionScrollStart)="scrollStart()"
      (ionScrollEnd)="scrollEnd()"
    >
      <app-device-content [page]="page" [scrolling]="scrolling()" />
    </ion-content>
  `,
})
export class DevicePageComponent {
  protected readonly page = inject(ActivatedRoute).snapshot.data
    .page as DevicePage;
  protected readonly title = DEVICE_PAGE_TITLES[this.page];
  protected readonly backHref = DEVICES_PATH;

  /** Sliders take no touch while the page scrolls and shortly after. */
  protected readonly scrolling = signal(false);
  private scrollEndTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly focusTarget = focusOnEnter();

  public constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.scrollEndTimer));
  }

  public async ionViewDidEnter(): Promise<void> {
    await this.focusTarget();
  }

  protected scrollStart(): void {
    clearTimeout(this.scrollEndTimer);
    this.scrolling.set(true);
  }

  protected scrollEnd(): void {
    clearTimeout(this.scrollEndTimer);
    this.scrollEndTimer = setTimeout(() => this.scrolling.set(false), 1000);
  }
}

export default DevicePageComponent;
