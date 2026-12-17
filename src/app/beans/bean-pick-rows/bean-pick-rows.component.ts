import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { snowOutline } from 'ionicons/icons';

import moment from 'moment';

import { GroupHeadComponent } from '../../../components/ui/group-head/group-head.component';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  beanPickRow,
  BeanPickRow,
} from '../../../stores/beans/bean-card-rules';
import {
  BEAN_STATE_NAMES,
  BEAN_STATES,
  beanPickRows,
} from '../../../stores/beans/bean-list-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { AppClock } from '../../../stores/core/app-clock';
import { countKey } from '../../../stores/core/count-key';
import { stateHeadWords } from '../../../stores/core/list-states';
import { numberText } from '../../../stores/core/number-text';
import { dayText, heldEmpty, ValueText } from '../../../stores/core/value-text';

/** The height of a row before it is measured: name, roaster and the values. */
const ROW_ESTIMATE = 120;

/** A value of a row under its label; "–" said "not recorded" without one. */
interface PickCell {
  readonly key: string;
  readonly label: string;
  readonly shown: string;
  readonly spoken: string;
}

/**
 * The beans of the page "Bean type" of the brew filter: every bean a row
 * with its name, below it the roaster, a frozen or thawed bean's freezing,
 * and three columns of roast date, what is consumed of the bag and roast
 * type, each under its label, "–" where none is recorded, so the columns
 * line up from row to row; narrow or at large text they stack. In stock,
 * frozen and archived each under a head with its count, the pinned first,
 * then by name, found by what the bean list searches. Each row is a box to
 * tick, named in the order shown.
 */
@Component({
  selector: 'app-bean-pick-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ListRowComponent,
    GroupHeadComponent,
    VirtualListComponent,
    VirtualRowDirective,
    IonIcon,
  ],
  styleUrl: './bean-pick-rows.component.scss',
  template: `
    @let shown = rows();
    <app-virtual-list
      [items]="shown"
      [itemKey]="rowKey"
      [estimateSize]="estimate"
      [clearOfAddButton]="false"
    >
      <!-- Always there, so a screen reader hears when the search finds nothing. -->
      <p class="none" role="status">{{ noneText() }}</p>
      <ng-template [appVirtualRow]="shown" let-row>
        @if (row.head; as head) {
          @let words = heads()[head.state];
          <app-group-head
            [label]="words.label"
            [count]="head.count"
            [say]="words.say"
          />
        }
        <app-list-row
          objectCard
          [line]="false"
          [title]="row.title"
          [subtitle]="row.roaster"
          [said]="row.said"
          [checked]="row.chosen"
          [panelId]="'bean-pick-' + row.key"
          (toggled)="toggle()(row.key)"
        >
          @if (row.frozen) {
            <p bqBelow class="frozen">
              @if (row.snow) {
                <ion-icon name="snow-outline" aria-hidden="true" />
              }
              {{ row.frozen }}
            </p>
          }
          <dl bqValues class="cells">
            @for (cell of row.cells; track cell.key) {
              <div class="cell">
                <dt>{{ cell.label }}</dt>
                <dd>{{ cell.shown }}</dd>
              </div>
            }
          </dl>
        </app-list-row>
      </ng-template>
    </app-virtual-list>
  `,
})
export class BeanPickRowsComponent {
  private readonly beanStore = inject(BeanStore);
  private readonly usage = inject(BeanUsageStore).usage;
  private readonly today = inject(AppClock).today;
  private readonly t = appText();
  private readonly language = appLanguage();

  // The inputs of `FacetRowsInputs`, which the page of the filter sets.
  public readonly picked = input<readonly string[]>([]);
  public readonly pinned = input<readonly string[]>([]);
  public readonly query = input('');
  public readonly toggle = input.required<(uuid: string) => void>();

  protected readonly rowKey = (row: { readonly key: string }): string =>
    row.key;
  protected readonly estimate = (): number => ROW_ESTIMATE;

  private readonly found = computed(() =>
    beanPickRows(this.beanStore.entries(), this.query(), this.pinned()),
  );
  /** The rows with their words, apart from the ticks, which change more often. */
  private readonly worded = computed(() => {
    const usage = this.usage();
    const day = this.dayOf();
    return this.found().map((row) => {
      const pick = beanPickRow(
        row.bean,
        (usage.get(row.key) ?? NO_USAGE).grams,
      );
      const roaster = pick.roaster
        ? 'text' in pick.roaster
          ? pick.roaster.text
          : this.t(pick.roaster.key)
        : '';
      const frozen = this.frozenText(pick, day);
      const cells = this.cells(pick, day);
      return {
        ...row,
        title: String(row.bean.name),
        roaster: roaster ? [roaster] : [],
        frozen: frozen?.shown ?? '',
        snow: pick.frozen?.key === 'FROZEN_BEANS',
        cells,
        said: [
          roaster,
          frozen?.spoken ?? '',
          ...cells.map((cell) => `${cell.label}: ${cell.spoken}`),
        ]
          .filter((part) => part !== '')
          .map((part) => `, ${part}`)
          .join(''),
      };
    });
  });
  /** The rows, each with whether it is ticked. */
  protected readonly rows = computed(() => {
    const picked = new Set(this.picked());
    return this.worded().map((row) => ({
      ...row,
      chosen: picked.has(row.key),
    }));
  });
  /** A stored day as shown and said, the year only outside this one. */
  private readonly dayOf = computed(() => {
    this.language();
    const formats = {
      date: this.t('PREPARATION_LIST_DATE'),
      withYear: this.t('PREPARATION_LIST_DATE_YEAR'),
    };
    const now = moment(this.today());
    return (stored: string): ValueText =>
      dayText(moment(stored).unix(), formats, now);
  });
  protected readonly heads = computed(() =>
    stateHeadWords(
      this.found(),
      BEAN_STATES,
      (state) => this.t(BEAN_STATE_NAMES[state]),
      (count) => {
        const text = countKey('BEAN_LIST_COUNT', count, this.language());
        return this.t(text.key, text.params);
      },
    ),
  );
  protected readonly noneText = computed(() => {
    const query = this.query().trim();
    return query && this.found().length === 0
      ? this.t('LIST_FILTER_SEARCH_NONE', { query })
      : '';
  });

  public constructor() {
    addIcons({ snowOutline });
  }

  /** "Frozen · K01 · since 12 Aug", "Thawed · K01". */
  private frozenText(
    pick: BeanPickRow,
    day: (stored: string) => ValueText,
  ): ValueText | undefined {
    const frozen = pick.frozen;
    if (!frozen) {
      return undefined;
    }
    const since = frozen.since ? day(frozen.since) : undefined;
    const words = (date?: string) =>
      [
        this.t(frozen.key),
        frozen.id ?? '',
        date ? this.t('BEAN_CARD_FROZEN_SINCE', { date }) : '',
      ]
        .filter((part) => part !== '')
        .join(' · ');
    return { shown: words(since?.shown), spoken: words(since?.spoken) };
  }

  /** Roast date, consumed and roast type, each "–" without a value. */
  private cells(
    pick: BeanPickRow,
    day: (stored: string) => ValueText,
  ): PickCell[] {
    const grams = (amount: number) =>
      numberText(amount, this.language(), { max: 1 });
    const roasted = pick.roasted ? day(pick.roasted) : undefined;
    const used = pick.used
      ? this.t('BEAN_PICK_USED', {
          used: grams(pick.used.grams),
          weight: grams(pick.used.weight),
        })
      : '';
    const type = pick.type ? this.t(pick.type) : '';
    const notRecorded = this.t('VALUE_NOT_RECORDED');
    const cell = (
      key: string,
      label: string,
      shown: string,
      spoken = shown,
    ): PickCell => ({
      key,
      label: this.t(label),
      ...heldEmpty({ shown, spoken }, notRecorded),
    });
    return [
      cell(
        'roasted',
        'BEAN_DATA_ROASTING_DATE',
        roasted?.shown ?? '',
        roasted?.spoken,
      ),
      cell('used', 'BEANS_AMOUNT_USED', used),
      cell('type', 'BEAN_DATA_ROASTING_TYPE', type),
    ];
  }
}
