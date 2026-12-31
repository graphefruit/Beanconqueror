import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonItem, IonLabel, IonList, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { sheetFrame } from '../../../components/ui/sheet/open-sheet';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { StatisticRangePlace } from '../../../stores/brews/statistic-rules';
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
        (click)="choose()"
      >
        <!-- Said with commas: a screen reader may read the dot between the words. -->
        <ion-label>
          <span aria-hidden="true">{{ 'STATISTIC_RANGE' | translate }}</span>
          <p aria-hidden="true">{{ shown() }}</p>
          @if (extra()) {
            <p aria-hidden="true">{{ extra() }}</p>
          }
          <span class="visually-hidden">{{ said() }}</span>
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
  /** Where the period is chosen, which says since when all time counts. */
  public readonly place = input<StatisticRangePlace>('overview');

  /** "This year", "2026". */
  protected readonly value = computed(() => {
    const texts = this.texts();
    const range = this.store.range();
    const hint = rangeHint(
      texts,
      range,
      this.store.now(),
      this.store.since()[this.place()],
    );
    const word = texts.translate(RANGE_WORDS[range.mode]);
    return hint ? [word, hint] : [word];
  });
  protected readonly shown = computed(() => this.value().join(' · '));
  /** "Period, This year, 2026, by roast date". */
  protected readonly said = computed(() =>
    [this.texts().translate('STATISTIC_RANGE'), ...this.value(), this.extra()]
      .filter((part) => part !== '')
      .join(', '),
  );

  protected async choose(): Promise<void> {
    const sheet = await this.modalController.create({
      component: StatisticRangeSheetComponent,
      cssClass: 'bq-sheet',
      componentProps: { place: this.place() },
      ...sheetFrame(this.tablet()),
    });
    await sheet.present();
  }
}
