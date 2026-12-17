import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { openOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { UIHelper } from '../../../services/uiHelper';

export const COMPATIBLE_DEVICES_URL =
  'https://beanconqueror.com/blog/compatible-devices/';

/**
 * Which devices work with the app: the website keeps the list current, the
 * texts of the app fell behind it. A link, as it leaves the app; it opens in
 * the browser of the system, not inside the app.
 */
@Component({
  selector: 'app-compatible-devices-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  styles: `
    :host {
      display: block;
      padding: var(--bq-space-3) var(--bq-gutter) 0;
    }

    a {
      display: inline-flex;
      align-items: center;
      gap: var(--bq-space-1);
      min-height: var(--bq-touch-target);
      color: var(--bq-text-link);
      font-size: var(--bq-type-body);
      font-weight: 600;
      line-height: var(--bq-leading-body);
      text-decoration: none;
    }

    a:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: var(--bq-focus-ring-width);
    }

    ion-icon {
      flex: none;
    }
  `,
  template: `
    <a [href]="url" (click)="open($event)">
      {{ 'DEVICES.COMPATIBLE_DEVICES' | translate }}
      <ion-icon name="open-outline" aria-hidden="true" />
    </a>
  `,
})
export class CompatibleDevicesLinkComponent {
  private readonly uiHelper = inject(UIHelper);
  protected readonly url = COMPATIBLE_DEVICES_URL;

  public constructor() {
    addIcons({ openOutline });
  }

  protected open(event: Event): void {
    event.preventDefault();
    this.uiHelper.openExternalWebpage(this.url);
  }
}
