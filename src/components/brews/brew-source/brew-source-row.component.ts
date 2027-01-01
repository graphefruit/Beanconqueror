import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { openOutline, phonePortraitOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import {
  BrewSource,
  shownForeignText,
} from '../../../stores/brews/brew-source-rules';
import { largeTextOfApp } from '../../ui/cell-grid/large-text';
import { ThumbComponent } from '../../ui/thumb/thumb.component';

const LONGEST_NAME = 80;

/**
 * Where a brew came from as the last row of a card: the app, its device, and with a link the
 * host that a tap opens. Only then the row is a key. It reaches to the edges of the card from
 * within the padding of `.bq-section-body`.
 */
@Component({
  selector: 'app-brew-source-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NgTemplateOutlet, ThumbComponent, TranslatePipe],
  styleUrl: './brew-source-row.component.scss',
  template: `
    @let link = source().link;
    <ng-template #content>
      @if (!isLarge()) {
        <app-thumb icon="phone-portrait-outline" />
      }
      <span class="words">
        <span class="line name">{{
          'TAKEOVER.SOURCE' | translate: { app: app() }
        }}</span>
        <span class="line">{{
          device() || ('TAKEOVER.SOURCE_ADDED' | translate)
        }}</span>
        @if (link) {
          <span class="line">{{
            'TAKEOVER.OPENS' | translate: { host: link.host }
          }}</span>
        }
      </span>
    </ng-template>
    @if (link) {
      <button
        type="button"
        class="row"
        [attr.aria-label]="
          (device()
            ? 'TAKEOVER.DETAIL_OPEN_SOURCE_SCREEN_READER'
            : 'TAKEOVER.DETAIL_OPEN_SOURCE_WITHOUT_DEVICE_SCREEN_READER'
          )
            | translate
              : { appName: app(), deviceName: device(), hostName: link.host }
        "
        (click)="opened.emit(link.url)"
      >
        <ng-container [ngTemplateOutlet]="content" />
        <ion-icon class="opens" name="open-outline" aria-hidden="true" />
      </button>
    } @else {
      <div class="row"><ng-container [ngTemplateOutlet]="content" /></div>
    }
  `,
})
export class BrewSourceRowComponent {
  public readonly source = input.required<BrewSource>();
  /** The address of the link, once it is tapped. */
  public readonly opened = output<string>();

  protected readonly isLarge = largeTextOfApp();
  protected readonly app = computed(() =>
    shownForeignText(this.source().app, LONGEST_NAME),
  );
  protected readonly device = computed(() =>
    shownForeignText(this.source().device, LONGEST_NAME),
  );

  public constructor() {
    addIcons({ openOutline, phonePortraitOutline });
  }
}
