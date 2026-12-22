import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { IonItem, IonLabel, IonList } from '@ionic/angular';

import moment from 'moment';

import { appLanguage, appText } from '../../services/i18n/app-language';
import { UIBeanHelper } from '../../services/uiBeanHelper';
import { BeanStore, toLegacyBean } from '../../stores/beans/bean.store';
import { AppClock } from '../../stores/core/app-clock';
import { numberText } from '../../stores/core/number-text';
import { GreenBeanStore } from '../../stores/green-beans/green-bean.store';
import { machineName } from '../../stores/roasting-machines/roasting-machine-rules';
import { RoastingMachineStore } from '../../stores/roasting-machines/roasting-machine.store';
import { RoastRow } from '../../stores/roasts/roast-history-rules';
import { PiecesComponent } from '../ui/pieces/pieces.component';
import { RoastHistoryAt, roastRowText } from './roast-row-texts';

/**
 * The roast history of a green bean or a machine as rows in a card, newest
 * first: one row per roast, the frozen portions of a bag as one. A row opens
 * the roasted bean (its first portion); "All roasts n" follows while there
 * are more roasts than rows.
 */
@Component({
  selector: 'app-roast-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonList, IonItem, IonLabel, PiecesComponent],
  host: { '[class.in-card]': 'inCard()' },
  styles: `
    /* In a group of a detail the rows sit on its card, at its text edge. */
    :host(.in-card) ion-list.bq-rows {
      margin: 0;
      border: 0;
      border-radius: 0;
      box-shadow: none;
      background: transparent;
    }

    :host(.in-card) ion-item {
      --background: transparent;
      --padding-start: 0;
      --inner-padding-end: 0;
    }

    /* Lines only between rows, none under the last. */
    :host(.in-card) ion-item:last-of-type {
      --inner-border-width: 0;
      --border-width: 0;
    }

    .title {
      display: block;
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    .parts {
      color: var(--bq-text-primary);
    }

    /* The date in bold, the pieces after it in the weight of the text. */
    .parts.dated {
      font-weight: 600;
      --bq-pieces-weight: 400;
    }

    /* Under the green bean the line is quieter. */
    .title + .parts {
      color: var(--bq-text-secondary);
    }

    .title + .parts {
      margin-top: var(--bq-text-gap);
    }

    .all-label {
      font-weight: 600;
    }

    .count {
      color: var(--bq-text-secondary);
      font-variant-numeric: tabular-nums;
    }
  `,
  template: `
    <ion-list
      class="bq-rows"
      [inset]="!inCard()"
      [lines]="inCard() ? 'inset' : undefined"
    >
      @for (row of texts(); track row.key; let index = $index) {
        <ion-item
          button
          detail="true"
          class="roast"
          (click)="open(rows()[index])"
        >
          <ion-label>
            <span class="visually-hidden">{{ row.said }}</span>
            <span aria-hidden="true">
              @if (row.title) {
                <span class="title">{{ row.title }}</span>
              }
              <app-pieces
                class="parts"
                [class.dated]="!!row.lead"
                [lead]="row.lead"
                [pieces]="row.rest"
                [quietFrom]="row.quietFrom"
              />
            </span>
          </ion-label>
        </ion-item>
      }
      @if (total() > rows().length) {
        <ion-item button detail="true" class="all" (click)="all.emit()">
          <ion-label>
            <span class="visually-hidden">{{ allSaid() }}</span>
            <span class="all-label" aria-hidden="true">{{
              t('ROAST_HISTORY_ALL')
            }}</span>
          </ion-label>
          <span slot="end" class="count" aria-hidden="true">{{
            totalShown()
          }}</span>
        </ion-item>
      }
    </ion-list>
  `,
})
export class RoastRowsComponent {
  private readonly beans = inject(BeanStore);
  private readonly greenBeans = inject(GreenBeanStore);
  private readonly machines = inject(RoastingMachineStore);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly today = inject(AppClock).today;
  private readonly language = appLanguage();
  protected readonly t = appText();

  public readonly rows = input.required<readonly RoastRow[]>();
  /** At a green bean each row names the machine; at a machine, the green bean. */
  public readonly at = input.required<RoastHistoryAt>();
  /** Inside a card of its own, such as a group of a detail: no card of the list. */
  public readonly inCard = input(false, { transform: booleanAttribute });
  /** All roasts; more than the rows add "All roasts". */
  public readonly total = input(0);
  public readonly all = output<void>();

  protected readonly texts = computed(() => {
    const language = this.language();
    const t = this.t;
    const greenBeans = new Map(
      this.greenBeans.entries().map((green) => [green.config.uuid, green.name]),
    );
    const machines = new Map(
      this.machines
        .entries()
        .map((machine) => [
          machine.config.uuid,
          machineName(machine, t('ROASTING_MACHINE_UNNAMED')),
        ]),
    );
    const words = {
      t,
      language,
      formats: {
        date: t('PREPARATION_LIST_DATE'),
        withYear: t('PREPARATION_LIST_DATE_YEAR'),
      },
      now: moment(this.today()),
      greenBeanName: (uuid: string) => greenBeans.get(uuid) ?? '',
      machineName: (uuid: string) => machines.get(uuid) ?? '',
    };
    // At a green bean the date leads in bold; under a green bean, and without
    // a date, nothing does.
    return this.rows().map((row) => {
      const text = roastRowText(row, this.at(), words);
      const [first, ...after] = text.parts;
      return text.title || !row.date
        ? { ...text, lead: '', rest: text.parts }
        : {
            ...text,
            lead: first,
            rest: after,
            quietFrom: text.quietFrom - 1,
          };
    });
  });

  protected readonly totalShown = computed(() =>
    numberText(this.total(), this.language(), { max: 0 }),
  );
  protected readonly allSaid = computed(() =>
    this.t('ROAST_HISTORY_ALL_SAY', { count: this.total() }),
  );

  /** The roasted bean of the row, its first portion, over the page. */
  protected async open(row: RoastRow): Promise<void> {
    const bean = this.beans.byUuid().get(row.bean.config?.uuid ?? '');
    if (bean) {
      await this.uiBeanHelper.detailBean(toLegacyBean(bean));
    }
  }
}
