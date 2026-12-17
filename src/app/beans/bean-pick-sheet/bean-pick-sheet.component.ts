import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonSearchbar,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import {
  CHOSEN_ROLE,
  openChosen,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { GroupHeadComponent } from '../../../components/ui/group-head/group-head.component';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { SEARCH_FROM } from '../../../data/search';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  BeanPickValue,
  beanPickValues,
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
import { dayText, ValueText } from '../../../stores/core/value-text';

/** The words of the chooser that come from where it opens. */
export interface BeanPickWords {
  readonly title: string;
  readonly done: string;
  readonly search: string;
  /** What a search without hits says, e.g. "No value matches “x”.". */
  readonly none: (query: string) => string;
}

/** The height of a row before it is measured: name and two lines below. */
const ROW_ESTIMATE = 96;

/**
 * Beans to choose several of, e.g. for a filter of the brews, as the bean
 * selection of before listed them: every bean a row with its name, below
 * it roaster, roast date, what is consumed of the bag, roast type and its
 * freezing; in stock, frozen and archived each under a head with its count,
 * by name, searchable by name and roaster from nine beans on. Each row is a
 * box to tick, named in the order shown; how many are ticked shows below
 * the search. "Done" closes with the beans ticked, × without.
 */
@Component({
  selector: 'app-bean-pick-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SearchbarNameDirective,
    ListRowComponent,
    GroupHeadComponent,
    VirtualListComponent,
    VirtualRowDirective,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonSearchbar,
    IonTitle,
    IonToolbar,
  ],
  styleUrl: './bean-pick-sheet.component.scss',
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="bq-head bq-head--sheet">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target, undefined, 'cancel')"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{ words().title }}</span>
        </ion-title>
        <ion-buttons slot="end">
          <ion-button class="done bq-text" (click)="done($event.target)">{{
            words().done
          }}</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @let shown = rows();
      <app-virtual-list
        [items]="shown"
        [itemKey]="rowKey"
        [estimateSize]="estimate"
        [clearOfAddButton]="false"
      >
        @if (searchable()) {
          <ion-searchbar
            class="search bq-field"
            [placeholder]="words().search"
            [searchName]="searchName()"
            [value]="query()"
            (ionInput)="query.set($event.detail.value ?? '')"
          />
        }
        <!-- Always there, so a screen reader hears what a tick or a search changes. -->
        <p class="status" role="status">
          {{ chosenText() }}
          @if (noneText(); as none) {
            <span class="none">{{ none }}</span>
          }
        </p>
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
            [subtitle]="row.parts"
            [said]="row.said"
            [checked]="row.chosen"
            [panelId]="'bean-pick-' + row.key"
            (toggled)="toggle(row.key)"
          />
        </ng-template>
      </app-virtual-list>
    </ion-content>
  `,
})
export class BeanPickSheetComponent {
  private readonly beanStore = inject(BeanStore);
  private readonly usage = inject(BeanUsageStore).usage;
  private readonly today = inject(AppClock).today;
  private readonly t = appText();
  private readonly language = appLanguage();

  /** The uuids of the beans ticked when the chooser opens. */
  public readonly chosen = input<readonly string[]>([]);
  public readonly words = input.required<BeanPickWords>();

  protected readonly picked = linkedSignal(() => [...this.chosen()]);
  protected readonly query = signal('');
  protected readonly rowKey = (row: { readonly key: string }): string =>
    row.key;
  protected readonly estimate = (): number => ROW_ESTIMATE;

  protected readonly searchable = computed(
    () => this.beanStore.entries().length >= SEARCH_FROM,
  );
  protected readonly searchName = computed(
    () => `${this.words().search}, ${this.words().title}`,
  );
  private readonly found = computed(() =>
    beanPickRows(this.beanStore.entries(), this.query()),
  );
  /** The rows with their words, apart from the ticks, which change more often. */
  private readonly worded = computed(() => {
    const usage = this.usage();
    const day = this.dayOf();
    return this.found().map((row) => {
      const values = beanPickValues(
        row.bean,
        (usage.get(row.key) ?? NO_USAGE).grams,
      );
      const texts = values.map((value) => this.valueText(value, day));
      return {
        ...row,
        title: String(row.bean.name),
        parts: texts.map((text) => text.shown),
        said: texts.map((text) => `, ${text.spoken}`).join(''),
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
  /** "2 chosen". */
  protected readonly chosenText = computed(() => {
    const text = countKey(
      'BEAN_PICK_CHOSEN',
      this.picked().length,
      this.language(),
    );
    return this.t(text.key, text.params);
  });
  protected readonly noneText = computed(() => {
    const query = this.query().trim();
    return query && this.found().length === 0 ? this.words().none(query) : '';
  });

  public constructor() {
    addIcons({ closeOutline });
  }

  /**
   * Opens the chooser: from the bottom on a phone, a centred dialog on a
   * tablet. Resolves the beans ticked; undefined when closed without.
   */
  public static async pick(
    modalController: ModalController,
    tablet: boolean,
    chosen: readonly string[],
    words: BeanPickWords,
  ): Promise<readonly string[] | undefined> {
    const result = await openChosen<{ chosen: string[] }>(
      modalController,
      tablet,
      BeanPickSheetComponent,
      { chosen, words },
    );
    return result?.chosen;
  }

  /** A value of a row in words: "Roast date: 20 Nov", "Consumed: 72g of 250g (178g)". */
  private valueText(
    value: BeanPickValue,
    day: (stored: string) => ValueText,
  ): ValueText {
    const labelled = (label: string, text: ValueText): ValueText => ({
      shown: `${this.t(label)}: ${text.shown}`,
      spoken: `${this.t(label)}: ${text.spoken}`,
    });
    const plain = (text: string): ValueText => ({ shown: text, spoken: text });
    switch (value.kind) {
      case 'roaster':
        return plain(
          'text' in value.part ? value.part.text : this.t(value.part.key),
        );
      case 'roasted':
        return labelled('BEAN_DATA_ROASTING_DATE', day(value.date));
      case 'used': {
        const grams = (amount: number) =>
          numberText(amount, this.language(), { max: 1 });
        return labelled(
          'BEANS_AMOUNT_USED',
          plain(
            this.t('BEAN_WEIGHT_ALREADY_USED', {
              gramUsed: grams(value.grams),
              gramTotal: grams(value.weight),
              leftOver: grams(Math.max(0, value.weight - value.grams)),
            }),
          ),
        );
      }
      case 'type':
        return plain(this.t(value.key));
      case 'frozen': {
        const head = [this.t(value.key), value.id ?? '']
          .filter((part) => part !== '')
          .join(' ');
        if (!value.date) {
          return plain(head);
        }
        const on = labelled('BEAN_DATA_FROZEN_DATE', day(value.date));
        return {
          shown: `${head}, ${on.shown}`,
          spoken: `${head}, ${on.spoken}`,
        };
      }
    }
  }

  protected toggle(key: string): void {
    this.picked.update((picked) =>
      picked.includes(key)
        ? picked.filter((one) => one !== key)
        : [...picked, key],
    );
  }

  protected done(from: EventTarget | null): Promise<void> {
    return this.close(from, { chosen: this.picked() }, CHOSEN_ROLE);
  }

  protected async close(
    from: EventTarget | null,
    data: { chosen: string[] } | undefined,
    role: string,
  ): Promise<void> {
    await (from as HTMLElement | null)
      ?.closest('ion-modal')
      ?.dismiss(data, role);
  }
}
