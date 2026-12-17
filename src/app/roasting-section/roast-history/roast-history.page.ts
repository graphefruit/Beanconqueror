import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';

import moment from 'moment';

import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { monthText } from '../../../stores/core/value-text';
import { GreenBeanStore } from '../../../stores/green-beans/green-bean.store';
import { machineName } from '../../../stores/roasting-machines/roasting-machine-rules';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import {
  roastHistory,
  RoastRow,
} from '../../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../../stores/roasts/roast-index.store';
import { RoastHistoryAt } from './roast-row-texts';
import { RoastRowsComponent } from './roast-rows.component';

/** The roasts of one month, under its name. */
interface Month {
  readonly key: string;
  readonly title: string;
  readonly rows: readonly RoastRow[];
}

/**
 * "Roasts": every roast of a green bean or a machine, by month, newest
 * first, in the rows of its detail. Over the detail as a modal, on a tablet
 * over list and detail; Back and Escape close it.
 */
@Component({
  selector: 'app-roast-history-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    RoastRowsComponent,
    VirtualListComponent,
    VirtualRowDirective,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonTitle,
    IonContent,
  ],
  styles: `
    .back {
      --color: var(--bq-text-primary);
      min-height: var(--bq-touch-target);
      font-size: var(--bq-type-backlink);
      text-transform: none;
      letter-spacing: normal;
    }

    .back ion-icon {
      font-size: var(--bq-space-6);
    }

    .meta {
      margin: var(--bq-space-2) var(--bq-gutter) 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .month {
      margin: var(--bq-space-4) var(--bq-gutter) var(--bq-space-2);
      font-size: var(--bq-type-caption);
      font-weight: 600;
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }
  `,
  template: `
    <ion-header>
      <ion-toolbar class="bq-head">
        <ion-buttons slot="start">
          <ion-button
            class="back"
            [attr.aria-label]="t('BACK')"
            (click)="close()"
          >
            <ion-icon name="beanconqueror-chevron-back" aria-hidden="true" />
            <span aria-hidden="true">{{ t('BACK') }}</span>
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{
            t('ROAST_HISTORY_TITLE')
          }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <p class="meta">{{ meta() }}</p>
      <app-virtual-list
        [items]="months()"
        [itemKey]="monthKey"
        [estimateSize]="estimate"
        [clearOfAddButton]="false"
      >
        <ng-template [appVirtualRow]="months()" let-month>
          <h2 class="month">{{ month.title }}</h2>
          <app-roast-rows [rows]="month.rows" [at]="at()" />
        </ng-template>
      </app-virtual-list>
    </ion-content>
  `,
})
export class RoastHistoryPage {
  private readonly modalController = inject(ModalController);
  private readonly index = inject(RoastIndexStore).index;
  private readonly greenBeans = inject(GreenBeanStore);
  private readonly machines = inject(RoastingMachineStore);
  private readonly language = appLanguage();
  protected readonly t = appText();

  public static readonly COMPONENT_ID = 'roast-history';

  /** Over a detail; resolves once it is closed again. */
  public static async open(
    modalController: ModalController,
    props: { at: RoastHistoryAt; uuid: string },
  ): Promise<void> {
    const modal = await modalController.create({
      component: RoastHistoryPage,
      id: RoastHistoryPage.COMPONENT_ID,
      cssClass: 'bq-detail-modal',
      componentProps: props,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public readonly at = input.required<RoastHistoryAt>();
  /** The green bean or the machine. */
  public readonly uuid = input.required<string>();

  protected readonly monthKey = (month: Month): string => month.key;
  protected readonly estimate = (month: Month): number =>
    40 + 62 * month.rows.length;

  private readonly roasts = computed(() => {
    const index = this.index();
    return (
      (this.at() === 'machine'
        ? index.byMachine.get(this.uuid())
        : index.byGreenBean.get(this.uuid())) ?? []
    );
  });

  protected readonly months = computed((): Month[] => {
    const rows = roastHistory(this.roasts(), Infinity).rows;
    const months: Month[] = [];
    for (const row of rows) {
      const day = moment(row.date);
      const key = day.isValid() ? day.format('YYYY-MM') : '';
      const last = months[months.length - 1];
      if (last?.key === key) {
        (last.rows as RoastRow[]).push(row);
      } else {
        months.push({
          key,
          title: key ? monthText(day.unix()) : '–',
          rows: [row],
        });
      }
    }
    return months;
  });

  /** "Kaffelogic Nano 7 · 30 roasts". */
  protected readonly meta = computed(() => {
    const unnamed = this.t('ROASTING_MACHINE_UNNAMED');
    const name =
      this.at() === 'machine'
        ? machineName(
            this.machines
              .entries()
              .find((machine) => machine.config.uuid === this.uuid()) ?? {
              name: '',
            },
            unnamed,
          )
        : (this.greenBeans
            .entries()
            .find((green) => green.config.uuid === this.uuid())?.name ?? '');
    const count = this.roasts().length;
    const roasts = countKey('ROAST_COUNT', count, this.language());
    return [
      name,
      this.t(roasts.key, {
        count: numberText(count, this.language(), { max: 0 }),
      }),
    ]
      .filter((part) => part !== '')
      .join('\u00a0· ');
  });

  protected close(): Promise<boolean> {
    return this.modalController.dismiss(
      undefined,
      undefined,
      RoastHistoryPage.COMPONENT_ID,
    );
  }
}
