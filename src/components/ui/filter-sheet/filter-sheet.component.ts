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
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/** A value of a section; `label` is shown as given. */
export interface FilterOption {
  readonly value: string;
  readonly label: string;
}

/** What the sheet sets: sort, its order, what shows and the values picked. */
export interface FilterState {
  readonly sort: string;
  readonly reversed: boolean;
  readonly show: string;
  readonly picked: readonly string[];
  /** Chosen through "Set sort order": its page opens next. */
  readonly arrange?: boolean;
}

/** The sections of the sheet of one list, in the words of the list. */
export interface FilterSheetModel {
  readonly sorts: readonly FilterOption[];
  /** The two orders of a sort: "Used last first", "Unused longest first". */
  readonly orders: (sort: string) => readonly [string, string];
  /** Current, archive, all with their counts; none for a list without archive. */
  readonly shows: readonly (FilterOption & { readonly count: number })[];
  /** Groups of values to pick several of, e.g. the styles. */
  readonly groups: readonly {
    readonly title: string;
    readonly options: readonly FilterOption[];
  }[];
  /**
   * The custom sort, which has no order: in its place a button that sets
   * it on a page of its own.
   */
  readonly arrange?: { readonly sort: string; readonly label: string };
  /** What a reset goes back to; the sort stays. */
  readonly defaults: FilterState;
  /** The words of the button for `state`: "7 methods". */
  readonly result: (state: FilterState) => string;
}

/** The role the sheet closes with when its button was chosen. */
const APPLIED = 'apply';

/**
 * The one sheet "Sort and filter" of a list (V4 2.2): sort as radio rows,
 * below it the order in the words of the sort, what shows as a segment with
 * the counts, values as chips to pick several. Nothing changes until its
 * button "Show 7 methods"; × closes without. Reset sets the filters back,
 * not the sort.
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
    IonTitle,
    IonContent,
    IonFooter,
    IonList,
    IonItem,
    IonRadioGroup,
    IonRadio,
    IonSegment,
    IonSegmentButton,
  ],
  styleUrl: './filter-sheet.component.scss',
  templateUrl: './filter-sheet.component.html',
})
export class FilterSheetComponent {
  public readonly model = input.required<FilterSheetModel>();
  public readonly state = input.required<FilterState>();

  protected readonly sort = linkedSignal(() => this.state().sort);
  protected readonly reversed = linkedSignal(() => this.state().reversed);
  protected readonly show = linkedSignal(() => this.state().show);
  protected readonly picked = linkedSignal(() => this.state().picked);

  protected readonly current = computed((): FilterState => ({
    sort: this.sort(),
    reversed: this.reversed(),
    show: this.show(),
    picked: this.picked(),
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
  protected readonly dirty = computed(() => {
    const defaults = this.model().defaults;
    return this.show() !== defaults.show || this.picked().length > 0;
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
  /** "7 · 4 · 11" under the segment. */
  protected readonly counts = computed(() =>
    this.model()
      .shows.map((show) => show.count)
      .join(' · '),
  );

  public constructor() {
    addIcons({ closeOutline });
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

  protected chooseShow(value: unknown): void {
    if (typeof value === 'string') {
      this.show.set(value);
    }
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
    this.show.set(this.model().defaults.show);
    this.picked.set([]);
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
