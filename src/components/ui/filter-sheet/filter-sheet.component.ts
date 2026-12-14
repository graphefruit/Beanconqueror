import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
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
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline, closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import {
  ChoiceMultiSheetComponent,
  MultiChoiceResult,
} from '../choice-multi-sheet/choice-multi-sheet.component';
import {
  ChoiceSheetComponent,
  openChosen,
} from '../choice-sheet/choice-sheet.component';

/** A value of a section; `label` is shown as given. */
export interface FilterOption {
  readonly value: string;
  readonly label: string;
}

/** What the sheet sets: sort, its order, the states ticked and the values picked. */
export interface FilterState {
  readonly sort: string;
  readonly reversed: boolean;
  /** The states the list keeps to, e.g. the archive; none for the start. */
  readonly only: readonly string[];
  readonly picked: readonly string[];
  /** The values chosen of each property of `FilterSheetModel.facets`. */
  readonly facets?: Readonly<Record<string, readonly string[]>>;
  /** Chosen through "Set sort order": its page opens next. */
  readonly arrange?: boolean;
}

/**
 * A property with many values, e.g. the beans: a row that names what is
 * chosen and opens a sheet of its own (V5 T3) with boxes, or with radio
 * rows for a `single` value.
 */
export interface FilterFacet {
  readonly key: string;
  readonly title: string;
  readonly options: readonly FilterOption[];
  readonly single?: boolean;
}

/** The sections of the sheet of one list, in the words of the list. */
export interface FilterSheetModel {
  readonly sorts: readonly FilterOption[];
  /** The two orders of a sort: "Used last first", "Unused longest first". */
  readonly orders: (sort: string) => readonly [string, string];
  /** The states to keep to, e.g. the archive, with their counts. */
  readonly only: readonly (FilterOption & { readonly count: number })[];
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
}

/** The role the sheet closes with when its button was chosen. */
const APPLIED = 'apply';

/**
 * The one sheet "Sort and filter" of a list (V4 2.2): sort as radio rows,
 * below it the order in the words of the sort, the states under "Filter" as
 * boxes with their counts (V5-11 b), values as chips to pick several.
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
  ],
  styleUrl: './filter-sheet.component.scss',
  templateUrl: './filter-sheet.component.html',
})
export class FilterSheetComponent {
  public readonly model = input.required<FilterSheetModel>();
  public readonly state = input.required<FilterState>();

  protected readonly sort = linkedSignal(() => this.state().sort);
  protected readonly reversed = linkedSignal(() => this.state().reversed);
  protected readonly only = linkedSignal(() => this.state().only);
  protected readonly picked = linkedSignal(() => this.state().picked);
  protected readonly facetValues = linkedSignal(
    () => this.state().facets ?? {},
  );

  protected readonly current = computed((): FilterState => ({
    sort: this.sort(),
    reversed: this.reversed(),
    only: this.only(),
    picked: this.picked(),
    facets: this.facetValues(),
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
  /** Whether a filter differs from the start; the sort is no filter. */
  protected readonly dirty = computed(
    () =>
      this.only().length > 0 ||
      this.picked().length > 0 ||
      Object.values(this.facetValues()).some((values) => values.length > 0),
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
  /** The states of the model, each with whether it is ticked. */
  protected readonly states = computed(() => {
    const only = this.only();
    return this.model().only.map((state) => ({
      ...state,
      checked: only.includes(state.value),
    }));
  });
  /** The groups of the model, each value with whether it is picked. */
  protected readonly groups = computed(() => {
    const picked = this.picked();
    return this.model().groups.map((group) => ({
      title: group.title,
      options: group.options.map((option) => ({
        ...option,
        pressed: picked.includes(option.value),
      })),
    }));
  });

  public constructor() {
    addIcons({ chevronForwardOutline, closeOutline });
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
      // As high as its content (V5 T2); with filters one size, which keeps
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

  protected toggle(value: string): void {
    const picked = this.picked();
    this.picked.set(
      picked.includes(value)
        ? picked.filter((one) => one !== value)
        : [...picked, value],
    );
  }

  protected reset(): void {
    this.only.set([]);
    this.picked.set([]);
    this.facetValues.set({});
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
  /** The first radio row of a single value: "All". */
  readonly all: string;
  readonly done: string;
  readonly search: string;
}

/**
 * Opens the sheet of a property (V5 T3): boxes with a search from nine
 * values, radio rows for a `single` value with "All" first. Resolves the
 * values chosen; undefined when it was closed without.
 */
export async function pickFacetValues(
  modalController: ModalController,
  tablet: boolean,
  facet: FilterFacet,
  chosen: readonly string[],
  words: FacetWords,
): Promise<readonly string[] | undefined> {
  if (facet.single) {
    const value = await openChosen<string>(
      modalController,
      tablet,
      ChoiceSheetComponent,
      {
        title: facet.title,
        options: [{ value: '', label: words.all }, ...facet.options],
        value: chosen[0] ?? '',
      },
    );
    return value === undefined ? undefined : value ? [value] : [];
  }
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
    },
  );
  return result?.chosen;
}
