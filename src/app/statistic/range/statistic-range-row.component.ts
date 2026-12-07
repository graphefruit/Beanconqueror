import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonItem, IonLabel, IonList, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { StatisticStore } from '../../../stores/statistics/statistic.store';
import { injectStatisticTexts } from '../statistic-texts';
import { RANGE_WORDS, rangeHint } from '../statistic-view';
import { StatisticRangeSheetComponent } from './statistic-range-sheet.component';

/**
 * The period of the statistics as one row, "Period · This year · 2026", that
 * opens the sheet to choose it; on the page Beans with the date it counts by.
 */
@Component({
  selector: 'app-statistic-range-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonList, IonItem, IonLabel],
  template: `
    <ion-list class="bq-rows" inset>
      <ion-item
        button
        detail="true"
        lines="none"
        class="range-row"
        aria-haspopup="dialog"
        [attr.aria-label]="say()"
        (click)="choose()"
      >
        <ion-label>
          {{ 'STATISTIC_RANGE' | translate }}
          <p>{{ value() }}</p>
          @if (extra()) {
            <p>{{ extra() }}</p>
          }
        </ion-label>
      </ion-item>
    </ion-list>
  `,
  styles: `
    :host {
      display: block;
      margin-block-start: var(--bq-space-3);
    }
  `,
})
export class StatisticRangeRowComponent {
  private readonly store = inject(StatisticStore);
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly texts = injectStatisticTexts();

  /** A line below the period, e.g. "by roast date". */
  public readonly extra = input('');

  /** "This year · 2026". */
  protected readonly value = computed(() => {
    const texts = this.texts();
    const range = this.store.range();
    const hint = rangeHint(
      texts,
      range,
      Math.floor(Date.now() / 1000),
      this.store.firstBrewAt(),
    );
    const word = texts.translate(RANGE_WORDS[range.mode]);
    return hint ? `${word} · ${hint}` : word;
  });
  protected readonly say = computed(() =>
    [
      this.texts().translate('STATISTIC_RANGE'),
      this.value().replace(' · ', ', '),
      this.extra(),
    ]
      .filter((part) => part !== '')
      .join(', '),
  );

  protected async choose(): Promise<void> {
    const sheet = await this.modalController.create({
      component: StatisticRangeSheetComponent,
      cssClass: 'bq-sheet',
      ...(this.tablet() ? {} : { breakpoints: [0, 1], initialBreakpoint: 1 }),
    });
    await sheet.present();
  }
}
