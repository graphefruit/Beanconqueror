import { NgComponentOutlet } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  signal,
  Type,
  viewChild,
  viewChildren,
} from '@angular/core';

import {
  IonButton,
  IonCheckbox,
  IonContent,
  IonFooter,
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonRange,
  IonSearchbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline, chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { focusControl } from '../../../app/settings/group/focus-setting';
import { leadUpInSheet } from '../../../classes/angular/lead-one-level-up';
import { SEARCH_FROM } from '../../../data/search';
import { PlainListDirective } from '../../../directive/plain-list.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import {
  ChoiceMultiSheetComponent,
  MultiChoiceResult,
} from '../choice-multi-sheet/choice-multi-sheet.component';
import { openChosen } from '../choice-sheet/choice-sheet.component';
import { SegmentComponent } from '../segment/segment.component';
import { SheetEdgeComponent } from '../sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../sheet-head/sheet-head.component';
import { keepInSight } from '../sheet/keep-in-sight';
import { sheetFrame } from '../sheet/open-sheet';

/** A value of a section; `label` is shown as given, `count` after it. */
export interface FilterOption {
  readonly value: string;
  readonly label: string;
  readonly count?: number;
  /** Archived: the sheet of a property lists it under a head of its own. */
  readonly archived?: boolean;
}

/** What the sheet sets: sort, its order, the states ticked and the values picked. */
export interface FilterState {
  readonly sort: string;
  readonly reversed: boolean;
  /** The states the list keeps to, e.g. the favourites; none for the start. */
  readonly only: readonly string[];
  /** The states ticked of `FilterSheetModel.show`. */
  readonly show?: readonly string[];
  /** The range chosen of `FilterSheetModel.range`. */
  readonly range?: FilterRange;
  readonly picked: readonly string[];
  /** The values chosen of each property of `FilterSheetModel.facets`. */
  readonly facets?: Readonly<Record<string, readonly string[]>>;
  /** Chosen through "Set sort order": its page opens next. */
  readonly arrange?: boolean;
}

export interface FilterRange {
  readonly lower: number;
  readonly upper: number;
}

/** A state to keep to, e.g. the favourites, with how many it holds. */
export type FilterStateOption = FilterOption & { readonly count: number };

/**
 * A property with many values, e.g. the beans: a row that names what is
 * chosen and opens a sheet of its own with boxes, or with `rows` a page of
 * the sheet with rows the property draws.
 */
export interface FilterFacet {
  readonly key: string;
  readonly title: string;
  readonly options: readonly FilterOption[];
  /** A component with the inputs of `FacetRowsInputs`. */
  readonly rows?: Type<unknown>;
  /** The values chosen in words, where they are none of the options, e.g. a range. */
  readonly text?: (chosen: readonly string[]) => string;
}

/**
 * What the page of a property gives the rows it draws: the values ticked,
 * those ticked when it opened, which stay on top, the search and how a tap
 * ticks a value. The rows say themselves when the search finds none.
 */
export interface FacetRowsInputs {
  readonly picked: readonly string[];
  readonly pinned: readonly string[];
  readonly query: string;
  readonly toggle: (value: string) => void;
}

/** The sections of the sheet of one list, in the words of the list. */
export interface FilterSheetModel {
  readonly sorts: readonly FilterOption[];
  /** The two orders of a sort: "Used last first", "Unused longest first". */
  readonly orders: (sort: string) => readonly [string, string];
  /** The states to keep to, e.g. the favourites, with their counts. */
  readonly only: readonly FilterStateOption[];
  /** A range of numbers, e.g. the rating, as a slider with two knobs. */
  readonly range?: {
    readonly title: string;
    readonly min: number;
    readonly max: number;
    readonly step: number;
    /** The range in words, e.g. "2–5". */
    readonly text: (range: FilterRange) => string;
  };
  /**
   * The states shown together, e.g. those in stock and the frozen ones: at
   * least one stays ticked, `start` while nothing else is chosen.
   */
  readonly show?: {
    readonly options: readonly FilterStateOption[];
    readonly start: readonly string[];
  };
  /** Groups of values to pick several of, e.g. the styles. */
  readonly groups: readonly {
    readonly title: string;
    readonly options: readonly FilterOption[];
  }[];
  /** Properties with a sheet of their own, below the groups. */
  readonly facets?: readonly FilterFacet[];
  /** Opens the sheet of a property; the values chosen, undefined when closed. */
  readonly openFacet?: (
    facet: FilterFacet,
    chosen: readonly string[],
  ) => Promise<readonly string[] | undefined>;
  /**
   * The custom sort, which has no order: in its place a button that sets
   * it on a page of its own.
   */
  readonly arrange?: { readonly sort: string; readonly label: string };
  /** The words of the button for `state`: "7 methods". */
  readonly result: (state: FilterState) => string;
  /** The counts of the states to keep to and of the values of the groups for `state`, in place of their own. */
  readonly counts?: (state: FilterState) => ReadonlyMap<string, number>;
  /** A sentence below the result for `state`, e.g. that matches are archived. */
  readonly note?: (state: FilterState) => string;
}

/** The role the sheet closes with when its button was chosen. */
const APPLIED = 'apply';

/** The id of the back button of a page, to take the focus. */
const BACK = 'back';

/** The start of the id of a row that opens a page; the group's index or the property's key follows. */
const ROW_ID = 'filter-sheet-facet-';

/** From this many values a group is one row with a page of its own, not chips. */
const ROW_FROM = 7;

/**
 * The values of a group as its page lists them: those picked when it opened
 * first, so a tick does not move a row, then by count, then by name; only
 * those containing `query`, as in the sheet of several values.
 */
export function facetOptions(
  options: readonly FilterOption[],
  pinned: readonly string[],
  query: string,
): FilterOption[] {
  const rank = (option: FilterOption) =>
    pinned.includes(option.value) ? 0 : 1;
  const wanted = query.trim().toLocaleLowerCase();
  return options
    .filter((option) => option.label.toLocaleLowerCase().includes(wanted))
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (b.count ?? 0) - (a.count ?? 0) ||
        a.label.localeCompare(b.label),
    );
}

/**
 * The one sheet "Sort and filter" of a list: sort as radio rows,
 * below it the order in the words of the sort as a segment, the states to show together
 * and those to keep to under "Filter" as boxes with their counts, values as
 * chips to pick several. A
 * group of many values is one row naming the picked, which opens its values
 * as boxes on a page of the sheet, searchable from nine on.
 * Nothing changes until its button "Show 7 methods"; × closes without.
 * Reset stands beside it while a filter is set, and sets the filters back,
 * not the sort.
 */
@Component({
  selector: 'app-filter-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonButton,
    IonIcon,
    IonContent,
    IonFooter,
    IonList,
    IonItem,
    IonRadioGroup,
    IonRadio,
    IonCheckbox,
    IonRange,
    IonSearchbar,
    NgComponentOutlet,
    PlainListDirective,
    RangeNameDirective,
    SearchbarNameDirective,
    SegmentComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
  ],
  styleUrl: './filter-sheet.component.scss',
  templateUrl: './filter-sheet.component.html',
})
export class FilterSheetComponent {
  private readonly content = viewChild(IonContent, {
    read: ElementRef<HTMLIonContentElement>,
  });
  private readonly sheetHead = viewChild<
    SheetHeadComponent,
    ElementRef<HTMLElement>
  >(SheetHeadComponent, { read: ElementRef });
  private readonly apply = viewChild.required('apply', {
    read: ElementRef<HTMLElement>,
  });
  private readonly foot = viewChild.required<
    IonFooter,
    ElementRef<HTMLElement>
  >(IonFooter, { read: ElementRef });
  private readonly pageRows = viewChildren('pageRow', {
    read: ElementRef<HTMLElement>,
  });

  public readonly model = input.required<FilterSheetModel>();
  public readonly state = input.required<FilterState>();

  protected readonly sort = linkedSignal(() => this.state().sort);
  protected readonly reversed = linkedSignal(() => this.state().reversed);
  protected readonly only = linkedSignal(() => this.state().only);
  protected readonly shown = linkedSignal(() => this.state().show ?? []);
  protected readonly picked = linkedSignal(() => this.state().picked);
  protected readonly facetValues = linkedSignal(
    () => this.state().facets ?? {},
  );
  /** The whole range of the model, which leaves nothing out. */
  private readonly fullRange = computed((): FilterRange | undefined => {
    const range = this.model().range;
    return range && { lower: range.min, upper: range.max };
  });
  protected readonly range = linkedSignal(
    () => this.state().range ?? this.fullRange(),
  );
  /** Where the knobs are, also while one is dragged. */
  protected readonly dragged = linkedSignal<unknown>(() => this.range());
  protected readonly rangeText = computed(() => {
    const range = this.dragged() as FilterRange | undefined;
    return range ? this.model().range?.text(range) : '';
  });

  protected readonly current = computed((): FilterState => ({
    sort: this.sort(),
    reversed: this.reversed(),
    only: this.only(),
    ...(this.model().show ? { show: this.shown() } : {}),
    picked: this.picked(),
    facets: this.facetValues(),
    ...(this.range() === undefined ? {} : { range: this.range() }),
  }));
  /** The two orders of the sort, each with whether it is the reversed one. */
  protected readonly orders = computed(() =>
    this.model()
      .orders(this.sort())
      .map((label, at) => ({ value: at === 1, label })),
  );
  /** The custom sort is chosen: its button instead of the order. */
  protected readonly arranging = computed(
    () => this.model().arrange?.sort === this.sort(),
  );
  protected readonly result = computed(() =>
    this.model().result(this.current()),
  );
  protected readonly note = computed(
    () => this.model().note?.(this.current()) ?? '',
  );
  protected readonly status = computed(() =>
    [this.result(), this.note()].filter((part) => !!part).join('. '),
  );
  /** The counts for the state chosen, if the model gives them. */
  private readonly counts = computed(() =>
    this.model().counts?.(this.current()),
  );
  /** The groups of the model with the counts for the state chosen. */
  private readonly counted = computed(() => {
    const counts = this.counts();
    return this.model().groups.map((group) => ({
      title: group.title,
      options: counts
        ? group.options.map((option) => ({
            ...option,
            count: counts.get(option.value) ?? 0,
          }))
        : group.options,
    }));
  });
  /** Whether a filter differs from the start; the sort is no filter. */
  protected readonly dirty = computed(() => {
    const range = this.range();
    const full = this.fullRange();
    return (
      this.only().length > 0 ||
      this.showMoved() ||
      this.picked().length > 0 ||
      range?.lower !== full?.lower ||
      range?.upper !== full?.upper ||
      Object.values(this.facetValues()).some((values) => values.length > 0)
    );
  });
  private readonly showMoved = computed(() => {
    const start = this.model().show?.start ?? [];
    const shown = this.shown();
    return (
      shown.length !== start.length || shown.some((one) => !start.includes(one))
    );
  });
  /** The states to show, each ticked or not; the last one ticked is kept. */
  protected readonly showStates = computed(() => {
    const shown = this.shown();
    return (this.model().show?.options ?? []).map((state) => ({
      ...state,
      checked: shown.includes(state.value),
      kept: shown.length === 1 && shown[0] === state.value,
    }));
  });
  protected readonly keeping = computed(() =>
    this.showStates().some((state) => state.kept),
  );
  /**
   * Each property with the names of its chosen values, or "All", and
   * whether it opens a page of the sheet rather than a sheet of its own.
   */
  protected readonly facetRows = computed(() => {
    const chosen = this.facetValues();
    return (this.model().facets ?? []).map((facet) => {
      const values = chosen[facet.key] ?? [];
      const names = facet.options
        .filter((option) => values.includes(option.value))
        .map((option) => option.label);
      return {
        facet,
        summary: facet.text?.(values) ?? names.join(', '),
        chosen: values.length > 0,
        page: facet.rows !== undefined,
      };
    });
  });
  /** The states to keep to, each with whether it is ticked. */
  protected readonly states = computed(() => {
    const only = this.only();
    const counts = this.counts();
    return this.model().only.map((state) => ({
      ...state,
      count: counts?.get(state.value) ?? state.count,
      checked: only.includes(state.value),
    }));
  });
  /**
   * The groups of the model, each value with whether it is picked; a group
   * of many values as a row with the names of the picked.
   */
  protected readonly groups = computed(() => {
    const picked = this.picked();
    return this.counted().map((group) => ({
      title: group.title,
      row: group.options.length >= ROW_FROM,
      chosen: group.options
        .filter((option) => picked.includes(option.value))
        .map((option) => option.label)
        .join(', '),
      options: group.options.map((option) => ({
        ...option,
        pressed: picked.includes(option.value),
      })),
    }));
  });

  /**
   * The page shown instead of the sheet, if any: a group by its index, a
   * property with rows of its own by its key.
   */
  protected readonly page = signal<number | string | null>(null);
  /** The values picked when the page opened; they stay on top. */
  private readonly pinned = signal<readonly string[]>([]);
  protected readonly query = signal('');
  protected readonly facet = computed(() => {
    const at = this.page();
    return typeof at === 'string' ? this.propertyPage(at) : this.groupPage(at);
  });
  /** Ticks or unticks a value of the property whose page is shown. */
  private readonly toggleFacetValue = (value: string): void => {
    const key = this.page();
    if (typeof key === 'string') {
      this.facetValues.update((all) => {
        const values = all[key] ?? [];
        return {
          ...all,
          [key]: values.includes(value)
            ? values.filter((one) => one !== value)
            : [...values, value],
        };
      });
    }
  };
  /**
   * The id of what takes the focus once rendered: the back button of a
   * page, or the row whose page was left.
   */
  private readonly focusNext = signal<string | null>(null);
  /** What was tapped or moved last. */
  protected touched: EventTarget | null = null;

  public constructor() {
    addIcons({ chevronBackOutline, chevronForwardOutline });
    leadUpInSheet(
      () => this.page() !== null,
      () => this.back(),
    );
    // It takes a line more for the key that sets back.
    keepInSight(
      () => this.touched,
      () => this.foot().nativeElement,
    );
    afterRenderEffect(() => {
      const next = this.focusNext();
      const target =
        next === BACK
          ? this.sheetHead()?.nativeElement.querySelector<HTMLElement>('.back')
          : this.pageRows().find((row) => row.nativeElement.id === next)
              ?.nativeElement;
      if (target) {
        this.focusNext.set(null);
        void focusControl(target);
      }
    });
  }

  /**
   * Opens the sheet: from the bottom on a phone, a centred dialog on a
   * tablet. Resolves the state chosen, or undefined when it was closed.
   */
  public static async open(
    modalController: ModalController,
    tablet: boolean,
    model: FilterSheetModel,
    state: FilterState,
  ): Promise<FilterState | undefined> {
    const looks = [
      // As high as its content; with filters one size, which keeps
      // the foot with its button in view.
      ...(model.groups.length > 0 ? ['bq-sheet--tall'] : []),
    ];
    const modal = await modalController.create({
      component: FilterSheetComponent,
      cssClass: looks.length > 0 ? ['bq-sheet', ...looks] : 'bq-sheet',
      ...sheetFrame(tablet),
      componentProps: { model, state },
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<FilterState>();
    return role === APPLIED ? data : undefined;
  }

  protected chooseSort(value: string): void {
    this.sort.set(value);
  }

  protected tick(value: string, checked: boolean): void {
    this.only.update((only) =>
      checked ? [...only, value] : only.filter((one) => one !== value),
    );
  }

  /** A state to show; the last one ticked stays, as the list shows one at least. */
  protected tickShown(value: string, checked: boolean): void {
    this.shown.update((shown) => {
      const rest = shown.filter((one) => one !== value);
      return checked ? [...rest, value] : rest.length > 0 ? rest : shown;
    });
  }

  protected toggle(value: string): void {
    const picked = this.picked();
    this.picked.set(
      picked.includes(value)
        ? picked.filter((one) => one !== value)
        : [...picked, value],
    );
  }

  protected pick(value: string, checked: boolean): void {
    this.picked.update((picked) =>
      checked
        ? [...picked.filter((one) => one !== value), value]
        : picked.filter((one) => one !== value),
    );
  }

  protected openPage(at: number | string): void {
    this.pinned.set(
      typeof at === 'string' ? (this.facetValues()[at] ?? []) : this.picked(),
    );
    this.query.set('');
    this.page.set(at);
    void this.content()?.nativeElement.scrollToTop?.();
    this.focusNext.set(BACK);
  }

  /** Back to the sheet, the focus on the row of the page. */
  protected back(): void {
    const at = this.page();
    this.page.set(null);
    this.focusNext.set(`${ROW_ID}${at}`);
  }

  /** "Clear selection": no value of the shown group or property picked. */
  protected clearPage(): void {
    const at = this.page();
    if (typeof at === 'string') {
      this.facetValues.update((all) => ({ ...all, [at]: [] }));
    } else {
      this.clearGroup(at);
    }
    this.leaveReset();
  }

  private clearGroup(at: number | null): void {
    const values = new Set(
      this.model().groups[at ?? -1]?.options.map((option) => option.value),
    );
    this.picked.update((picked) => picked.filter((one) => !values.has(one)));
  }

  /** The page of a group: its values as boxes, the picked when it opened first. */
  private groupPage(at: number | null) {
    const group = at === null ? undefined : this.counted()[at];
    if (!group) {
      return undefined;
    }
    const picked = this.picked();
    return {
      title: group.title,
      query: this.query().trim(),
      searchable: group.options.length >= SEARCH_FROM,
      any: group.options.some((option) => picked.includes(option.value)),
      options: facetOptions(group.options, this.pinned(), this.query()).map(
        (option) => ({
          ...option,
          checked: picked.includes(option.value),
          say:
            option.count === undefined
              ? option.label
              : `${option.label}, ${option.count}`,
        }),
      ),
      rows: undefined,
    };
  }

  /** The page of a property with the rows it draws itself. */
  private propertyPage(key: string) {
    const facet = this.model().facets?.find((one) => one.key === key);
    if (!facet?.rows) {
      return undefined;
    }
    const picked = this.facetValues()[key] ?? [];
    const inputs: FacetRowsInputs = {
      picked,
      pinned: this.pinned(),
      query: this.query(),
      toggle: this.toggleFacetValue,
    };
    return {
      title: facet.title,
      query: this.query().trim(),
      searchable: facet.options.length >= SEARCH_FROM,
      any: picked.length > 0,
      options: [],
      rows: { component: facet.rows, inputs },
    };
  }

  protected reset(): void {
    this.only.set([]);
    this.shown.set(this.model().show?.start ?? []);
    this.picked.set([]);
    this.facetValues.set({});
    this.range.set(this.fullRange());
    this.leaveReset();
  }

  /** The button that sets back is gone once it has: the focus goes to its neighbour. */
  private leaveReset(): void {
    void focusControl(this.apply().nativeElement);
  }

  /** Ionic gives a two-knob range as an object, a one-knob range as a number. */
  protected chooseRange(value: unknown): void {
    if (typeof value === 'object' && value !== null) {
      const { lower, upper } = value as FilterRange;
      this.range.set({ lower, upper });
    }
  }

  /** The sheet of a property; what it closes with is chosen. */
  protected async openFacet(facet: FilterFacet): Promise<void> {
    const chosen = await this.model().openFacet?.(
      facet,
      this.facetValues()[facet.key] ?? [],
    );
    if (chosen !== undefined) {
      this.facetValues.update((all) => ({ ...all, [facet.key]: chosen }));
    }
  }

  protected async close(
    from: EventTarget | null,
    apply: boolean,
    arrange = false,
  ): Promise<void> {
    const modal = (from as HTMLElement | null)?.closest('ion-modal');
    await modal?.dismiss(
      apply
        ? arrange
          ? { ...this.current(), arrange }
          : this.current()
        : undefined,
      apply ? APPLIED : 'cancel',
    );
  }
}

/** The words of the sheet of a property. */
export interface FacetWords {
  readonly done: string;
  readonly search: string;
  /** The head over the archived values. */
  readonly archived: string;
  /** What a search without hits says, e.g. "No value matches “x”.". */
  readonly none: (query: string) => string;
}

/**
 * Opens the sheet of a property: boxes with a search from nine values, the
 * archived ones under their own head. Resolves the values chosen; undefined
 * when it was closed without.
 */
export async function pickFacetValues(
  modalController: ModalController,
  tablet: boolean,
  facet: FilterFacet,
  chosen: readonly string[],
  words: FacetWords,
): Promise<readonly string[] | undefined> {
  const result = await openChosen<MultiChoiceResult>(
    modalController,
    tablet,
    ChoiceMultiSheetComponent,
    {
      title: facet.title,
      sections: [
        {
          title: '',
          options: facet.options.filter((option) => !option.archived),
        },
        {
          title: words.archived,
          options: facet.options.filter((option) => option.archived),
        },
      ],
      chosen,
      doneLabel: words.done,
      searchLabel: words.search,
      // The sheet names its search after the property: "Search, Beans".
      searchName: `${words.search}, ${facet.title}`,
      none: words.none,
    },
  );
  return result?.chosen;
}
