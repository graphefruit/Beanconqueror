import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
  IonTitle,
  IonToolbar,
  ModalController,
  NavController,
} from '@ionic/angular';

import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { countKey } from '../../stores/core/count-key';
import { numberText } from '../../stores/core/number-text';
import { monthText } from '../../stores/core/value-text';
import { GreenBeanStore } from '../../stores/green-beans/green-bean.store';
import { machineName } from '../../stores/roasting-machines/roasting-machine-rules';
import { RoastingMachineStore } from '../../stores/roasting-machines/roasting-machine.store';
import {
  roastHistory,
  roastMonths,
  RoastRow,
} from '../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../stores/roasts/roast-index.store';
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
 * first, in the rows of its detail. On a phone a page in the stack of the
 * profile after the detail; on a tablet a modal over list and detail, which
 * Back and Escape close.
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
  private readonly navController = inject(NavController);
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly route = inject(ActivatedRoute, { optional: true })?.snapshot;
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

  /** A page takes both from its route. */
  public readonly at = input<RoastHistoryAt>(
    (this.route?.data['at'] as RoastHistoryAt | undefined) ?? 'green',
  );
  /** The green bean or the machine. */
  public readonly uuid = input<string>(this.route?.paramMap.get('uuid') ?? '');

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

  protected readonly months = computed((): Month[] =>
    roastMonths(roastHistory(this.roasts(), Infinity).rows).map((month) => ({
      key: String(month.at),
      title: month.at === null ? '–' : monthText(month.at),
      rows: month.rows,
    })),
  );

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

  protected async close(): Promise<void> {
    if (this.hostModal) {
      await this.modalController.dismiss(
        undefined,
        undefined,
        RoastHistoryPage.COMPONENT_ID,
      );
      return;
    }
    // Up to the detail rather than back in the history, which a link opened
    // straight on this page does not have.
    const list = this.route?.data['list'] as string | undefined;
    await this.navController.navigateBack(
      list ? [list, this.uuid()] : '/home/profile',
    );
  }
}

export default RoastHistoryPage;
