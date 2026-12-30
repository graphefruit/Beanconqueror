import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';

import {
  IonContent,
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonSearchbar,
  ModalController,
  Platform,
  RadioGroupCustomEvent,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cloudUploadOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PlainListDirective } from '../../../directive/plain-list.directive';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { listStatusAnnouncer } from '../../../services/a11y/list-status';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BrewListStore } from '../../../stores/brews/brew-list.store';
import { clockText } from '../../../stores/core/clock-text';
import { countKey } from '../../../stores/core/count-key';
import { settingsDay } from '../../../stores/core/value-text';
import { GraphStore } from '../../../stores/graphs/graph.store';
import {
  brewOptions,
  filterCount,
  graphOptions,
  NO_REFERENCE_FILTER,
  ReferenceFilter,
  ReferenceFor,
  ReferenceOption,
  referenceSuggestions,
  shownOptions,
  SuggestionReason,
} from '../../../stores/graphs/reference-choice-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { HeaderButtonComponent } from '../../header/header-button.component';
import {
  ActiveChip,
  ActiveChipsComponent,
} from '../../ui/active-chips/active-chips.component';
import {
  CHOSEN_ROLE,
  chosenByPointer,
  radioChosenByKey,
} from '../../ui/choice-sheet/choice-sheet.component';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import {
  FilterSheetComponent,
  FilterState,
} from '../../ui/filter-sheet/filter-sheet.component';
import { SheetHeadComponent } from '../../ui/sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../../ui/sheet/open-sheet';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../virtual-list/virtual-list.component';

/** The value of "None", among the keys of the options. */
export const NO_REFERENCE = 'none';

/** What the sheet closed with: a key of `ReferenceOption`, or "None". */
export type ReferenceChoice =
  | { readonly role: 'chosen'; readonly key: string; readonly name: string }
  | { readonly role: 'add' }
  | { readonly role: 'back' };

/** What a tap on a curve closes the sheet with. */
interface Chosen {
  readonly key: string;
  readonly name: string;
}

/** Where the sheet is opened from and what it starts with. */
export interface ReferenceChoiceContext {
  /** The brew the suggestions are like; none for a curve of the library. */
  readonly for?: ReferenceFor;
  /** The key of the reference chosen now, else none. */
  readonly current?: string;
  /** From the large graph: what is chosen is only shown, never saved. */
  readonly viewOnly?: boolean;
  /** Opened from the sheet "View": "‹" goes back to it. */
  readonly fromView?: boolean;
}

/** A row of the radio group, as shown and said. */
interface ChoiceRow {
  readonly key: string;
  readonly name: string;
  /** "Same bean · 15 Dec · 0:29"; said with commas. */
  readonly sub: string;
  readonly said: string;
}

const ADD_ROLE = 'add';
const BACK_ROLE = 'back';
const FILTER_ONLY = 'only';
const FILTER_ARCHIVE = 'archive';

/**
 * "Choose reference curve" in one sheet, 90 % high: the saved reference,
 * "None" and up to three suggestions on top, below them "All", the curves
 * of the library and the brews with a curve mixed, newest first, with a
 * search and "Filter". A tap takes the curve and closes; at the end the
 * way to add a curve. Opened from
 * the large graph it only shows what is chosen ("View only").
 */
@Component({
  selector: 'app-reference-choice-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonContent,
    IonIcon,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonSearchbar,
    PlainListDirective,
    SearchbarNameDirective,
    SheetHeadComponent,
    HeaderButtonComponent,
    ActiveChipsComponent,
    EmptyStateComponent,
    VirtualListComponent,
    VirtualRowDirective,
  ],
  styleUrl: './reference-choice-sheet.component.scss',
  template: `
    <app-sheet-head
      [title]="'CHOOSE_REFERENCE_GRAPH' | translate"
      [backName]="
        context().fromView ? ('GRAPH_BACK_TO_VIEW' | translate) : undefined
      "
      (closed)="close($event)"
      (back)="leave(backRole)"
    >
      @if (context().viewOnly) {
        <p class="sub">{{ 'GRAPH_VIEW_ONLY' | translate }}</p>
      }
    </app-sheet-head>
    <ion-content>
      <!-- Each group holds its radios only; headings, search and "Filter"
           stand between the groups. -->
      @if (!narrowed()) {
        <ion-radio-group
          [value]="current()"
          [attr.aria-label]="'CHOOSE_REFERENCE_GRAPH' | translate"
          (ionChange)="choose($event)"
          (keydown)="chooseByKey($event)"
        >
          <ion-list class="bq-rows bq-choice" inset plainList>
            @for (row of top(); track row.key) {
              <ion-item lines="full">
                <ion-radio
                  [value]="row.key"
                  justify="start"
                  labelPlacement="end"
                >
                  <span class="visually-hidden">{{ row.said }}</span>
                  <span class="name" aria-hidden="true">{{ row.name }}</span>
                  @if (row.sub) {
                    <span class="hint" aria-hidden="true">{{ row.sub }}</span>
                  }
                </ion-radio>
              </ion-item>
            }
          </ion-list>
        </ion-radio-group>
        @if (suggestions().length > 0) {
          <h2 class="bq-section-title">
            {{ 'GRAPH_SUGGESTIONS' | translate }}
          </h2>
          <ion-radio-group
            [value]="current()"
            [attr.aria-label]="'GRAPH_SUGGESTIONS' | translate"
            (ionChange)="choose($event)"
            (keydown)="chooseByKey($event)"
          >
            <ion-list class="bq-rows bq-choice" inset plainList>
              @for (row of suggestions(); track row.key) {
                <ion-item lines="full">
                  <ion-radio
                    [value]="row.key"
                    justify="start"
                    labelPlacement="end"
                  >
                    <span class="visually-hidden">{{ row.said }}</span>
                    <span class="name" aria-hidden="true">{{ row.name }}</span>
                    <span class="hint" aria-hidden="true">{{ row.sub }}</span>
                  </ion-radio>
                </ion-item>
              }
            </ion-list>
          </ion-radio-group>
        }
      }
      @if (any()) {
        <h2 class="bq-section-title">{{ 'GRAPH_ALL' | translate }}</h2>
        <div class="search-row">
          <ion-searchbar
            class="bq-search bq-search-pick"
            [value]="query()"
            [searchName]="'GRAPH_SEARCH_CURVES' | translate"
            namePlaceholder
            [debounce]="0"
            (ionInput)="query.set($event.detail.value ?? '')"
          />
          <app-header-button
            icon="options-outline"
            buttonClass="filter"
            hasPopup="dialog"
            [count]="filters()"
            [ariaLabel]="filterSay()"
            (clicked)="openFilter()"
          />
        </div>
        <app-active-chips
          [chips]="chips()"
          [status]="narrowed() ? hits() : ''"
          (removed)="removeChip($event)"
          (cleared)="resetFilters()"
        />
        @if (all().length === 0) {
          <app-empty-state
            icon="search-outline"
            [text]="'GRAPH_CHOICE_NONE' | translate: { query: query() }"
            [live]="true"
          />
        }
        <!-- The rows of "All" are the one list, each row a card of its own
             that only draws its part of the frame. -->
        <ion-radio-group
          [value]="current()"
          [attr.aria-label]="'GRAPH_ALL' | translate"
          (ionChange)="choose($event)"
          (keydown)="chooseByKey($event)"
        >
          <app-virtual-list
            [items]="all()"
            [itemKey]="rowKey"
            [estimateSize]="64"
            [clearOfAddButton]="false"
          >
            <ng-template [appVirtualRow]="all()" let-row>
              <ion-list
                class="bq-rows bq-choice all"
                inset
                plainList
                [class.first]="row.key === ends().first"
                [class.last]="row.key === ends().last"
              >
                <ion-item lines="full">
                  <ion-radio
                    [value]="row.key"
                    justify="start"
                    labelPlacement="end"
                  >
                    <span class="visually-hidden">{{ row.said }}</span>
                    <span class="name" aria-hidden="true">{{ row.name }}</span>
                    <span class="hint" aria-hidden="true">{{ row.sub }}</span>
                  </ion-radio>
                </ion-item>
              </ion-list>
            </ng-template>
          </app-virtual-list>
        </ion-radio-group>
      } @else {
        <app-empty-state
          icon="analytics-outline"
          [text]="'GRAPH_CHOICE_EMPTY' | translate"
          [action]="'GRAPH_ADD_ELLIPSIS' | translate"
          (acted)="leave(addRole)"
        />
      }
      @if (any()) {
        <ion-list class="bq-rows ways" inset>
          <ion-item
            lines="none"
            button
            detail="false"
            class="add"
            (click)="leave(addRole)"
          >
            <ion-icon
              slot="start"
              name="cloud-upload-outline"
              aria-hidden="true"
            />
            {{ 'GRAPH_ADD_ELLIPSIS' | translate }}
          </ion-item>
        </ion-list>
      }
    </ion-content>
  `,
})
export class ReferenceChoiceSheetComponent {
  private readonly modalController = inject(ModalController);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly platform = inject(Platform);
  private readonly graphs = inject(GraphStore);
  private readonly brews = inject(BrewListStore);
  private readonly beans = inject(BeanStore);
  private readonly preparations = inject(PreparationStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly t = appText();
  private readonly language = appLanguage();

  public readonly context = input<ReferenceChoiceContext>({});

  protected readonly addRole = ADD_ROLE;
  protected readonly backRole = BACK_ROLE;
  protected readonly rowKey = (row: ChoiceRow): string => row.key;

  protected readonly query = signal('');
  protected readonly filter = signal<ReferenceFilter>(NO_REFERENCE_FILTER);

  protected readonly current = computed(
    () => this.context().current ?? NO_REFERENCE,
  );

  private readonly graphOptions = computed(() =>
    graphOptions(this.graphs.entries()),
  );
  private readonly brewOptions = computed(() => {
    const beans = new Map(
      this.beans.entries().map((bean) => [bean.config.uuid, bean.name]),
    );
    const methods = new Map(
      this.preparations
        .entries()
        .map((method) => [method.config.uuid, method.name]),
    );
    return brewOptions(this.brews.segments(), {
      bean: (uuid) => beans.get(uuid) ?? '',
      method: (uuid) => methods.get(uuid) ?? '',
    });
  });
  private readonly byKey = computed(
    () =>
      new Map(
        [...this.graphOptions(), ...this.brewOptions()].map((one) => [
          one.key,
          one,
        ]),
      ),
  );
  /** The first and last row of "All", which round the group off. */
  protected readonly ends = computed(() => {
    const rows = this.all();
    return { first: rows[0]?.key, last: rows.at(-1)?.key };
  });
  /** There is a curve to choose at all. */
  protected readonly any = computed(() => this.byKey().size > 0);

  private readonly suggested = computed(() =>
    referenceSuggestions(
      this.context().for,
      this.brewOptions(),
      this.context().current,
    ),
  );
  /** The saved one and "None". */
  protected readonly top = computed((): ChoiceRow[] => {
    const saved = this.byKey().get(this.context().current ?? '');
    const none = this.t('GRAPH_NONE');
    return [
      ...(saved ? [this.row(saved, this.t('GRAPH_SAVED'))] : []),
      { key: NO_REFERENCE, name: none, sub: '', said: none },
    ];
  });
  protected readonly suggestions = computed((): ChoiceRow[] =>
    this.suggested().map(({ option, reason }) =>
      this.row(option, this.reasonText(reason)),
    ),
  );
  /** The keys on top, which "All" leaves out while nothing narrows it. */
  private readonly topKeys = computed(
    () =>
      new Set([
        ...(this.context().current ? [this.context().current] : []),
        ...this.suggested().map((one) => one.option.key),
      ]),
  );
  protected readonly filters = computed(() => filterCount(this.filter()));
  protected readonly narrowed = computed(
    () => this.query().trim() !== '' || this.filters() > 0,
  );
  private readonly shown = computed(() =>
    shownOptions(
      this.graphOptions(),
      this.brewOptions(),
      this.filter(),
      this.query(),
      this.topKeys(),
    ),
  );
  protected readonly all = computed((): ChoiceRow[] =>
    this.shown().map((one) => this.row(one, '')),
  );
  /** "6 results", "No results". */
  protected readonly hits = computed(() => this.hitsOf(this.shown().length));

  protected readonly chips = computed((): ActiveChip[] => [
    ...(this.filter().onlyCurves
      ? [{ key: FILTER_ONLY, label: this.t('GRAPH_ONLY_CURVES') }]
      : []),
    ...(this.filter().withArchive
      ? [{ key: FILTER_ARCHIVE, label: this.t('GRAPH_WITH_ARCHIVE') }]
      : []),
  ]);

  protected readonly filterSay = computed(() => {
    const said = this.t('GRAPH_FILTER');
    const filters = this.filters();
    if (filters === 0) {
      return said;
    }
    const set = countKey('LIST_FILTER_SAY_SET', filters, this.language());
    return `${said}, ${this.t(set.key, set.params)}`;
  });

  // Said after the search pauses, and after a chip was removed.
  private readonly status = listStatusAnnouncer('reference-choice', () => ({
    narrowed: this.narrowed(),
    status: this.hits(),
    count: this.hits(),
  }));

  public constructor() {
    addIcons({ cloudUploadOutline });
  }

  /**
   * Opens the sheet; resolves the key chosen, "None" as `NO_REFERENCE`, or
   * "add"; undefined when closed.
   */
  public static async open(
    modalController: ModalController,
    tablet: boolean,
    context: ReferenceChoiceContext,
  ): Promise<ReferenceChoice | undefined> {
    const { data, role } = await openSheet<Chosen>(modalController, {
      component: ReferenceChoiceSheetComponent,
      props: { context },
      tablet,
      tall: true,
      focus: 'title',
    });
    if (role === CHOSEN_ROLE && data !== undefined) {
      return { role: 'chosen', ...data };
    }
    return role === ADD_ROLE || role === BACK_ROLE ? { role } : undefined;
  }

  protected choose(event: RadioGroupCustomEvent<string>): void {
    if (chosenByPointer(event)) {
      void closeSheet(
        event.target,
        this.chosen(event.detail.value),
        CHOSEN_ROLE,
      );
    }
  }

  protected chooseByKey(event: KeyboardEvent): void {
    const radio = radioChosenByKey(event);
    if (radio) {
      void closeSheet(radio, this.chosen(radio.value as string), CHOSEN_ROLE);
    }
  }

  protected close(from: EventTarget | null): Promise<void> {
    return closeSheet(from);
  }

  /** Closes the sheet towards the form that adds a curve, or back to "View". */
  protected leave(role: string): void {
    void closeSheet(this.host.nativeElement, undefined, role);
  }

  /**
   * The sheet "Filter" over this one: only the curves of the library, with
   * the archive, and the order of the dates. Its count is the count of "All"
   * for what it shows, worked out as the list does.
   */
  protected async openFilter(): Promise<void> {
    const filter = this.filter();
    const count = (state: FilterState) =>
      shownOptions(
        this.graphOptions(),
        this.brewOptions(),
        this.filterOf(state),
        this.query(),
        this.topKeys(),
      ).length;
    const chosen = await FilterSheetComponent.open(
      this.modalController,
      this.platform.is('tablet'),
      {
        sorts: [{ value: 'date', label: this.t('GRAPH_SORT_DATE') }],
        orders: () => [
          this.t('GRAPH_NEWEST_FIRST'),
          this.t('GRAPH_OLDEST_FIRST'),
        ],
        only: [
          {
            value: FILTER_ONLY,
            label: this.t('GRAPH_ONLY_CURVES'),
            count: this.graphOptions().filter((one) => !one.archived).length,
          },
          {
            value: FILTER_ARCHIVE,
            label: this.t('GRAPH_WITH_ARCHIVE'),
            count: [...this.byKey().values()].filter((one) => one.archived)
              .length,
          },
        ],
        groups: [],
        result: (state) => this.hitsOf(count(state)),
      },
      {
        sort: 'date',
        reversed: filter.oldestFirst,
        only: [
          ...(filter.onlyCurves ? [FILTER_ONLY] : []),
          ...(filter.withArchive ? [FILTER_ARCHIVE] : []),
        ],
        picked: [],
      },
    );
    if (chosen) {
      this.filter.set(this.filterOf(chosen));
    }
  }

  protected removeChip(key: string): void {
    const label = this.chips().find((chip) => chip.key === key)?.label ?? '';
    this.filter.update((filter) => ({
      ...filter,
      ...(key === FILTER_ONLY ? { onlyCurves: false } : {}),
      ...(key === FILTER_ARCHIVE ? { withArchive: false } : {}),
    }));
    this.status.removed(label);
  }

  protected resetFilters(): void {
    this.filter.update((filter) => ({
      ...NO_REFERENCE_FILTER,
      oldestFirst: filter.oldestFirst,
    }));
    this.status.removed(this.t('LIST_FILTER_RESET_ALL'));
  }

  private chosen(key: string): Chosen {
    const option = this.byKey().get(key);
    return { key, name: option ? this.row(option, '').name : '' };
  }

  private filterOf(state: FilterState): ReferenceFilter {
    return {
      onlyCurves: state.only.includes(FILTER_ONLY),
      withArchive: state.only.includes(FILTER_ARCHIVE),
      oldestFirst: state.reversed,
    };
  }

  private hitsOf(count: number): string {
    if (count === 0) {
      return this.t('GRAPH_HITS_NONE');
    }
    const text = countKey('GRAPH_HITS', count, this.language());
    return this.t(text.key, text.params);
  }

  private reasonText(reason: SuggestionReason): string {
    return this.t(`GRAPH_SUGGESTION_${reason}`);
  }

  /** "Same bean · 15 Dec · 0:29", "Reference curve · 2 Dec · archived". */
  private row(option: ReferenceOption, lead: string): ChoiceRow {
    const parts = [
      lead,
      option.kind === 'graph' ? this.t('GRAPH_REFERENCE_CURVE') : '',
      option.at ? settingsDay(option.at, this.settings().date_format) : '',
      option.seconds > 0 ? clockText(option.seconds) : '',
      option.method,
      option.archived ? this.t('MILL_CARD_SAY_ARCHIVED') : '',
    ].filter((part) => part !== '');
    const name = option.name || this.t('BREW_CARD_NO_BEAN');
    return {
      key: option.key,
      name,
      sub: parts.join(' · '),
      said: [name, ...parts].join(', '),
    };
  }
}
