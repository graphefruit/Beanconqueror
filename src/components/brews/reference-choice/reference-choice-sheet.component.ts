import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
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
import {
  analyticsOutline,
  cloudUploadOutline,
  optionsOutline,
  searchOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import {
  BrewFilterParts,
  BrewState,
} from '../../../app/brew/brew-filter/brew-filter-parts';
import { PlainListDirective } from '../../../directive/plain-list.directive';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { BREW_SORT_AFTER } from '../../../enums/brews/brewSortAfter';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { listStatusAnnouncer } from '../../../services/a11y/list-status';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { BeanStore } from '../../../stores/beans/bean.store';
import {
  BREW_START,
  brewFilterValues,
  withoutBrewFilterValue,
} from '../../../stores/brews/brew-list-view-rules';
import { BrewListStore } from '../../../stores/brews/brew-list.store';
import { clockText } from '../../../stores/core/clock-text';
import { countKey } from '../../../stores/core/count-key';
import { settingsDay } from '../../../stores/core/value-text';
import { GraphStore } from '../../../stores/graphs/graph.store';
import {
  aboveScale,
  archivedMatches,
  brewOptions,
  FILTER_ARCHIVE,
  FILTER_ONLY,
  filterCount,
  fromReferenceState,
  graphOptions,
  leavesOutCurves,
  noReferenceFilter,
  ReferenceFilter,
  ReferenceFor,
  ReferenceOption,
  ReferenceStock,
  referenceSuggestions,
  shownOptions,
  SuggestionReason,
  toReferenceState,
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
  FilterSheetModel,
  FilterState,
  FilterStateOption,
} from '../../ui/filter-sheet/filter-sheet.component';
import { SheetEdgeComponent } from '../../ui/sheet-edge/sheet-edge.component';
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
const FILTER_BUTTON = '.search-row ion-button.filter';

/**
 * "Choose reference curve" in one sheet, 90 % high: the saved reference,
 * "None" and up to three suggestions on top, below them "All", the curves
 * of the library and the brews with a curve mixed, newest first, with a
 * search and "Filter", which narrows the brews as in the brew list. A tap
 * takes the curve and closes; at the end the way to add a curve. Opened from
 * the large graph it only shows what is chosen ("View only"). Search and
 * filters last while the sheet is open.
 */
@Component({
  selector: 'app-reference-choice-sheet',
  host: { class: 'bq-page' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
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
    SheetEdgeComponent,
    SheetHeadComponent,
    HeaderButtonComponent,
    ActiveChipsComponent,
    EmptyStateComponent,
    VirtualListComponent,
    VirtualRowDirective,
  ],
  styleUrl: './reference-choice-sheet.component.scss',
  templateUrl: './reference-choice-sheet.component.html',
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
  private readonly parts = inject(BrewFilterParts);
  private readonly injector = inject(Injector);
  private readonly t = appText();
  private readonly language = appLanguage();

  public readonly context = input<ReferenceChoiceContext>({});

  protected readonly addRole = ADD_ROLE;
  protected readonly backRole = BACK_ROLE;
  protected readonly rowKey = (row: ChoiceRow): string => row.key;

  protected readonly query = signal('');
  /** As the brew list: a search through all brews is not for every keystroke. */
  protected readonly searchDebounce = 300;
  private readonly maxRating = computed(() => this.settings().brew_rating);
  protected readonly filter = signal<ReferenceFilter>(
    noReferenceFilter(this.maxRating()),
  );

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
  private readonly stock = computed((): ReferenceStock => ({
    graphs: this.graphOptions(),
    brews: this.brewOptions(),
    references: this.brews.references(),
    maxRating: this.maxRating(),
  }));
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
  protected readonly filters = computed(() =>
    filterCount(this.filter(), this.maxRating()),
  );
  protected readonly narrowed = computed(
    () => this.query().trim() !== '' || this.filters() > 0,
  );
  private readonly shown = computed(() =>
    shownOptions(this.stock(), this.filter(), this.query(), this.topKeys()),
  );
  protected readonly all = computed((): ChoiceRow[] =>
    this.shown().map((one) => this.row(one, '')),
  );
  /** "6 results", "No results". */
  protected readonly hits = computed(() => this.hitsOf(this.shown().length));

  /** Without a row: what was not found, and the way to what the archive has of it. */
  protected readonly empty = computed(() => {
    if (this.shown().length > 0) {
      return undefined;
    }
    const query = this.query().trim();
    const archived = this.archivedNote(this.filter());
    const text = query
      ? this.t('GRAPH_CHOICE_NONE', { query })
      : this.filters() > 0
        ? this.t('GRAPH_CHOICE_NONE_FILTERED')
        : '';
    // Every current curve is on top: nothing is missing but the archive.
    if (text === '' && archived === '') {
      return undefined;
    }
    return {
      text: text || archived,
      note: text ? archived : '',
      action: archived ? this.t('GRAPH_WITH_ARCHIVE') : '',
    };
  });

  protected readonly chips = computed((): ActiveChip[] => [
    ...(this.filter().onlyCurves
      ? [{ key: FILTER_ONLY, label: this.t('GRAPH_ONLY_CURVES') }]
      : []),
    ...(this.filter().withArchive
      ? [{ key: FILTER_ARCHIVE, label: this.t('GRAPH_WITH_ARCHIVE') }]
      : []),
    ...brewFilterValues(this.filter().brews, BREW_START, this.maxRating()).map(
      (value) => ({
        key: value.key,
        label: this.parts.chipLabel(value, this.filter().brews.rating),
      }),
    ),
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
    addIcons({
      analyticsOutline,
      cloudUploadOutline,
      optionsOutline,
      searchOutline,
    });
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
   * The sheet "Sort and filter" over this one: the order of the dates, only
   * the curves of the library, with the archive, and what the brew list
   * filters by. Its count is the count of "All" for what it shows, worked
   * out as the list does.
   */
  protected async openFilter(): Promise<void> {
    const chosen = await FilterSheetComponent.open(
      this.modalController,
      this.platform.is('tablet'),
      this.filterModel(),
      toReferenceState(this.filter(), this.maxRating()),
    );
    if (chosen) {
      this.filter.set(this.filterOf(chosen));
    }
  }

  /** The archive too, from the list that found nothing without it. */
  protected showArchive(): void {
    this.filter.update((filter) => ({ ...filter, withArchive: true }));
    this.focusOn(`app-active-chips [data-key="${FILTER_ARCHIVE}"]`);
  }

  protected removeChip(key: string): void {
    const label = this.chips().find((chip) => chip.key === key)?.label ?? '';
    this.filter.update((filter) => ({
      ...filter,
      ...(key === FILTER_ONLY ? { onlyCurves: false } : {}),
      ...(key === FILTER_ARCHIVE ? { withArchive: false } : {}),
      brews: withoutBrewFilterValue(
        filter.brews,
        BREW_START,
        this.maxRating(),
        key,
      ).filter,
    }));
    this.status.removed(label);
    if (this.chips().length === 0) {
      this.focusOn(FILTER_BUTTON);
    }
  }

  protected resetFilters(): void {
    this.filter.update(({ oldestFirst }) => ({
      ...noReferenceFilter(this.maxRating()),
      oldestFirst,
    }));
    this.status.removed(this.t('LIST_FILTER_RESET_ALL'));
    this.focusOn(FILTER_BUTTON);
  }

  private filterModel(): FilterSheetModel {
    return {
      sorts: [
        { value: BREW_SORT_AFTER.BREW_DATE, label: this.t('GRAPH_SORT_DATE') },
      ],
      orders: () => [
        this.t('GRAPH_NEWEST_FIRST'),
        this.t('GRAPH_OLDEST_FIRST'),
      ],
      only: this.boxes(this.filter().withArchive),
      groups: [],
      ...this.parts.sections(),
      counts: (state) =>
        new Map(
          this.boxes(this.filterOf(state).withArchive).map((box) => [
            box.value,
            box.count,
          ]),
        ),
      result: (state) =>
        this.hitsOf(
          shownOptions(
            this.stock(),
            this.filterOf(state),
            this.query(),
            this.topKeys(),
          ).length,
        ),
      note: (state) => this.noteOf(this.filterOf(state)),
    };
  }

  /** The boxes under "Filter"; only that of the archive counts what is archived whether it is ticked or not. */
  private boxes(withArchive: boolean): FilterStateOption[] {
    const within = (one: ReferenceOption) => withArchive || !one.archived;
    const brews = this.brewOptions().filter(within);
    const count = (state: BrewState) =>
      brews.filter((one) => one.row[state] === true).length;
    return [
      {
        value: FILTER_ONLY,
        label: this.t('GRAPH_ONLY_CURVES'),
        count: this.graphOptions().filter(within).length,
      },
      {
        value: FILTER_ARCHIVE,
        label: this.t('GRAPH_WITH_ARCHIVE'),
        count: [...this.byKey().values()].filter((one) => one.archived).length,
      },
      ...this.parts.boxes(['favourite', 'best_brew'], count),
    ];
  }

  /** One sentence at most: what is archived, above the scale, or left out. */
  private noteOf(filter: ReferenceFilter): string {
    return (
      this.archivedNote(filter) ||
      this.parts.ratingNote(filter.brews, () =>
        aboveScale(this.stock(), filter, this.query()),
      ) ||
      (leavesOutCurves(this.stock(), filter, this.query())
        ? this.t('GRAPH_FILTER_NO_CURVES')
        : '')
    );
  }

  /** "3 more in the archive"; empty with the archive or without a match. */
  private archivedNote(filter: ReferenceFilter): string {
    const count = archivedMatches(
      this.stock(),
      filter,
      this.query(),
      this.topKeys(),
    );
    const text = countKey('GRAPH_FILTER_IN_ARCHIVE', count, this.language());
    return count > 0 ? this.t(text.key, text.params) : '';
  }

  private focusOn(selector: string): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(selector),
    );
  }

  private chosen(key: string): Chosen {
    const option = this.byKey().get(key);
    return { key, name: option ? this.row(option, '').name : '' };
  }

  private filterOf(state: FilterState): ReferenceFilter {
    return fromReferenceState(state, this.maxRating(), (tool) =>
      this.parts.methodOfTool(tool),
    );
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
