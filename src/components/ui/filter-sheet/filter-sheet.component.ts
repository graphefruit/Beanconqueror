import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonRange,
  IonSearchbar,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronBackOutline,
  chevronForwardOutline,
  closeOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { focusControl } from '../../../app/settings/group/focus-setting';
import { SEARCH_FROM } from '../../../data/search';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { ChipGroupComponent } from '../chip-group/chip-group.component';
import {
  ChoiceMultiSheetComponent,
  MultiChoiceResult,
} from '../choice-multi-sheet/choice-multi-sheet.component';
import { openChosen } from '../choice-sheet/choice-sheet.component';

/** A value of a section; `label` is shown as given, `count` after it. */
export interface FilterOption {
  readonly value: string;
  readonly label: string;
  readonly count?: number;
}

/** What the sheet sets: sort, its order, the states ticked and the values picked. */
export interface FilterState {
  readonly sort: string;
  readonly reversed: boolean;
  /** The states the list keeps to, e.g. the favourites; none for the start. */
  readonly only: readonly string[];
  /** The states ticked of `FilterSheetModel.show`. */
  readonly show?: readonly string[];
  /** The part of the list shown, of `FilterSheetModel.segments`. */
  readonly segment?: string;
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
 * A part of the list shown on its own, e.g. the archive, with the states
 * it offers and their counts in it.
 */
export interface FilterSegment {
  readonly value: string;
  readonly label: string;
  readonly only: readonly FilterStateOption[];
}

/**
 * A property with many values, e.g. the beans: a row that names what is
 * chosen and opens a sheet of its own with boxes.
 */
export interface FilterFacet {
  readonly key: string;
  readonly title: string;
  readonly options: readonly FilterOption[];
}

/** The sections of the sheet of one list, in the words of the list. */
export interface FilterSheetModel {
  readonly sorts: readonly FilterOption[];
  /** The two orders of a sort: "Used last first", "Unused longest first". */
  readonly orders: (sort: string) => readonly [string, string];
  /** The states to keep to, e.g. the archive, with their counts. */
  readonly only: readonly FilterStateOption[];
  /**
   * The parts of the list, one shown at a time, the first by default; each
   * brings its states in place of `only`. Ticked states narrow within it.
   */
  readonly segments?: readonly FilterSegment[];
  /** A range of numbers, e.g. the rating, as a slider with two knobs. */
  readonly range?: {
    readonly title: string;
    readonly min: number;
    readonly max: number;
    readonly step: number;
    /** The range in words, e.g. "2–5". */
    readonly text: (range: FilterRange) => string;
    /** The value on the pin of a knob. */
    readonly pin: (value: number) => string;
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
  /** The counts of the values of the groups for `state`, in place of their own. */
  readonly counts?: (state: FilterState) => ReadonlyMap<string, number>;
  /** A sentence below the result for `state`, e.g. that matches are archived. */
  readonly note?: (state: FilterState) => string;
}

/** The role the sheet closes with when its button was chosen. */
const APPLIED = 'apply';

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
 * below it the order in the words of the sort, the states to show together
 * and those to keep to under "Filter" as boxes with their counts, values as
 * chips to pick several. A
 * group of many values is one row naming the picked, which opens its values
 * as boxes on a page of the sheet, searchable from nine on.
 * Nothing changes until its button "Show 7 methods"; × closes without.
 * Reset sets the filters back, not the sort.
 */
@Component({
  selector: 'app-filter-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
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
    RangeNameDirective,
    SearchbarNameDirective,
    ChipGroupComponent,
  ],
  styleUrl: './filter-sheet.component.scss',
  templateUrl: './filter-sheet.component.html',
})
export class FilterSheetComponent {
  private readonly content = viewChild(IonContent, {
    read: ElementRef<HTMLIonContentElement>,
  });
  private readonly backButton = viewChild('backButton', {
    read: ElementRef<HTMLElement>,
  });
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
  /** The first part of the list, shown without a choice. */
  private readonly firstSegment = computed(
    () => this.model().segments?.[0]?.value,
  );
  protected readonly segment = linkedSignal(
    () => this.state().segment ?? this.firstSegment(),
  );
  /** The whole range of the model, which leaves nothing out. */
  private readonly fullRange = computed((): FilterRange | undefined => {
    const range = this.model().range;
    return range && { lower: range.min, upper: range.max };
  });
  protected readonly range = linkedSignal(
    () => this.state().range ?? this.fullRange(),
  );
  protected readonly rangeText = computed(() => {
    const range = this.range();
    return range ? this.model().range?.text(range) : '';
  });

  protected readonly current = computed((): FilterState => ({
    sort: this.sort(),
    reversed: this.reversed(),
    only: this.only(),
    ...(this.model().show ? { show: this.shown() } : {}),
    picked: this.picked(),
    facets: this.facetValues(),
    ...(this.segment() === undefined ? {} : { segment: this.segment() }),
    ...(this.range() === undefined ? {} : { range: this.range() }),
  }));
  protected readonly orders = computed(() => this.model().orders(this.sort()));
  /** The custom sort is chosen: its button instead of the order. */
  protected readonly arranging = computed(
    () => this.model().arrange?.sort === this.sort(),
  );
  protected readonly order = computed(() => (this.reversed() ? '1' : '0'));
  protected readonly result = computed(() =>
    this.model().result(this.current()),
  );
  protected readonly note = computed(
    () => this.model().note?.(this.current()) ?? '',
  );
  protected readonly status = computed(() =>
    [this.result(), this.note()].filter((part) => !!part).join('. '),
  );
  /** The groups of the model with the counts for the state chosen. */
  private readonly counted = computed(() => {
    const counts = this.model().counts?.(this.current());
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
      this.segment() !== this.firstSegment() ||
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
  /** Each property with the names of its chosen values, or "All". */
  protected readonly facetRows = computed(() => {
    const chosen = this.facetValues();
    return (this.model().facets ?? []).map((facet) => {
      const values = chosen[facet.key] ?? [];
      const names = facet.options
        .filter((option) => values.includes(option.value))
        .map((option) => option.label);
      return { facet, summary: names.join(', '), chosen: values.length > 0 };
    });
  });
  /** The states of the part shown, each with whether it is ticked. */
  protected readonly states = computed(() => {
    const only = this.only();
    const model = this.model();
    const offered =
      model.segments?.find((one) => one.value === this.segment())?.only ??
      model.only;
    return offered.map((state) => ({
      ...state,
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

  /** The group whose page is shown instead of the sheet, if any. */
  protected readonly page = signal<number | null>(null);
  /** The values picked when the page opened; they stay on top. */
  private readonly pinned = signal<readonly string[]>([]);
  protected readonly query = signal('');
  protected readonly facet = computed(() => {
    const at = this.page();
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
    };
  });
  /**
   * What takes the focus once rendered: the back button of a page, or the
   * row of the group whose page was left.
   */
  private readonly focusNext = signal<'back' | number | null>(null);

  public constructor() {
    addIcons({ chevronBackOutline, chevronForwardOutline, closeOutline });
    afterRenderEffect(() => {
      const next = this.focusNext();
      const target =
        next === 'back'
          ? this.backButton()
          : this.pageRows().find(
              (row) => row.nativeElement.id === `filter-sheet-facet-${next}`,
            );
      if (target) {
        this.focusNext.set(null);
        void focusControl(target.nativeElement);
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
    const modal = await modalController.create({
      component: FilterSheetComponent,
      // As high as its content; with filters one size, which keeps
      // the foot with its button in view.
      cssClass:
        model.groups.length > 0 ? ['bq-sheet', 'bq-sheet--tall'] : 'bq-sheet',
      ...(tablet ? {} : { breakpoints: [0, 1], initialBreakpoint: 1 }),
      componentProps: { model, state },
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<FilterState>();
    return role === APPLIED ? data : undefined;
  }

  protected chooseSort(value: string): void {
    this.sort.set(value);
  }

  protected chooseOrder(value: string): void {
    this.reversed.set(value === '1');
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

  protected openPage(at: number): void {
    this.pinned.set(this.picked());
    this.query.set('');
    this.page.set(at);
    void this.content()?.nativeElement.scrollToTop?.();
    this.focusNext.set('back');
  }

  /** Back to the sheet, the focus on the row of the group. */
  protected back(): void {
    const at = this.page();
    this.page.set(null);
    this.focusNext.set(at);
  }

  /** "Clear selection": no value of the shown group picked. */
  protected clearPage(): void {
    const values = new Set(
      this.model().groups[this.page() ?? -1]?.options.map(
        (option) => option.value,
      ),
    );
    this.picked.update((picked) => picked.filter((one) => !values.has(one)));
  }

  protected reset(): void {
    this.only.set([]);
    this.shown.set(this.model().show?.start ?? []);
    this.picked.set([]);
    this.facetValues.set({});
    this.segment.set(this.firstSegment());
    this.range.set(this.fullRange());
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
  /** What a search without hits says, e.g. "No value matches “x”.". */
  readonly none: (query: string) => string;
}

/**
 * Opens the sheet of a property: boxes with a search from nine values.
 * Resolves the values chosen; undefined when it was closed without.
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
      sections: [{ title: '', options: facet.options }],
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
