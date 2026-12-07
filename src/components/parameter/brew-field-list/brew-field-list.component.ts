import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
} from '@angular/core';

import {
  IonItem,
  IonList,
  IonReorder,
  IonReorderGroup,
  IonToggle,
  ItemReorderEventDetail,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import SETTINGS_TRACKING from '../../../data/tracking/settingsTracking';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import {
  BrewOrderField,
  movedBrewFields,
  readBrewFieldOrder,
  withUnlistedInPlace,
} from '../../../stores/brews/brew-field-order-rules';
import {
  BrewFieldRow,
  brewFieldRows,
} from '../../../stores/brews/brew-field-rows-rules';
import { ReorderMove } from '../../reorder-buttons/reorder-buttons.component';
import { BrewFieldSheetComponent } from '../brew-field-sheet/brew-field-sheet.component';
import {
  BrewParameters,
  BrewParameterSection,
  CustomParameterEditor,
  CustomParameters,
  isBrewQuantityFixed,
} from '../custom-parameter-editor';

/** A row as the list shows it. */
export interface ShownBrewField extends BrewFieldRow {
  /** The translated name, with the second name after a slash. */
  readonly name: string;
  /** What else is set for the field: "preset · on the card". */
  readonly hint: string;
  /** The name of the row for screen readers: name and hint. */
  readonly say: string;
}

/** What the sheet of a field reads and changes through the list. */
export interface BrewFieldSheetHost {
  rows(): readonly ShownBrewField[];
  toggle(
    key: string,
    section: BrewParameterSection,
    value: boolean,
  ): Promise<void>;
  move(move: ReorderMove): Promise<void>;
}

/**
 * All fields of a method as one list in the order of the brew form: whether
 * each is in the form, a handle to drag it, and a tap on the row opens its
 * sheet with what else the former tabs set (preset, card, repeat) and the
 * moves without dragging. The switches for all fields follow the list.
 */
@Component({
  selector: 'brew-field-list',
  templateUrl: './brew-field-list.component.html',
  styleUrl: './brew-field-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonList,
    IonItem,
    IonToggle,
    IonReorderGroup,
    IonReorder,
  ],
})
export class BrewFieldListComponent implements BrewFieldSheetHost {
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly translate = inject(TranslateService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly injector = inject(Injector);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  public readonly data = input.required<CustomParameters>();
  /** A field was switched or moved; a method changes in place. */
  public readonly changed = output<void>();

  private readonly editor = new CustomParameterEditor();
  /** Counts the changes of a method, which keeps the same object. */
  private readonly version = signal(0);
  private readonly espresso = computed(() => isBrewQuantityFixed(this.data()));
  /**
   * The order of the last move while moves are still being written, one after
   * the other: a write that is done must not show an older order meanwhile.
   */
  private readonly moving = signal<readonly BrewOrderField[] | undefined>(
    undefined,
  );
  private writes = 0;
  /** The shown rows: moved at once, read again once all moves are done. */
  public readonly rows = computed<readonly ShownBrewField[]>(() => {
    this.version();
    const rows = brewFieldRows(this.data(), this.espresso()).map((row) =>
      this.shown(row),
    );
    const order = this.moving();
    if (!order) {
      return rows;
    }
    const byKey = new Map(rows.map((row) => [row.key, row]));
    return order.flatMap((key) => byKey.get(key) ?? []);
  });
  /** "10 of 26 in the form". */
  protected readonly count = computed(() =>
    this.t('PREPARATION_FORM_FIELDS_COUNT', {
      count: this.rows().filter((row) => row.inForm).length,
      total: this.rows().length,
    }),
  );
  protected readonly listName = computed(
    () => `${this.t('PREPARATION_FORM_FIELDS')}, ${this.count()}`,
  );
  /** The switches for all fields, below the list. */
  protected readonly all = computed(() => {
    this.version();
    const data = this.data();
    return {
      preset: data.manage_parameters.set_last_coffee_brew,
      repeat: data.repeat_coffee_parameters.repeat_coffee_active,
      beanAge: data.visible_list_view_parameters.bean_age_by_brew_date,
    };
  });

  private shown(row: BrewFieldRow): ShownBrewField {
    const label = this.t(row.label);
    const name = row.alias ? `${label} / ${this.t(row.alias)}` : label;
    const parts = [
      row.prefilled ? this.t('PREPARATION_FIELDS_PREFILLED') : '',
      row.onCard ? this.t('PREPARATION_FIELDS_ON_CARD') : '',
    ].filter((part) => part !== '');
    return {
      ...row,
      name,
      hint: parts.join(' · '),
      say: [name, ...parts].join(', '),
    };
  }

  /** Switches `key` of `section`, as the former tab of that set did. */
  public async toggle(
    key: string,
    section: BrewParameterSection,
    value: boolean,
  ): Promise<void> {
    await this.editor.toggle(
      this.data(),
      section,
      // Every set the list switches has the field.
      key as keyof BrewParameters[BrewParameterSection],
      value,
    );
    this.done();
  }

  protected reorder(event: CustomEvent<ItemReorderEventDetail>): void {
    // The list keeps the place the field was dropped at.
    event.detail.complete();
    void this.move(event.detail);
  }

  /** The same move as a drag, made with the buttons of the sheet. */
  public async move({ from, to }: ReorderMove): Promise<void> {
    const data = this.data();
    if (data instanceof Preparation) {
      this.uiAnalytics.trackEvent(
        PREPARATION_TRACKING.TITLE,
        PREPARATION_TRACKING.ACTIONS.REORDER_BREW,
      );
    } else {
      this.uiAnalytics.trackEvent(
        SETTINGS_TRACKING.TITLE,
        SETTINGS_TRACKING.ACTIONS.REORDER_BREW,
      );
    }
    const moved = movedBrewFields(
      this.rows().map((row) => row.key),
      from,
      to,
    );
    // Fields the list does not show keep their place.
    const order = withUnlistedInPlace(
      this.moving() ?? readBrewFieldOrder(data.brew_order),
      moved,
    );
    this.moving.set(order);
    this.writes++;
    try {
      await this.editor.reorder(data, order);
    } finally {
      if (--this.writes === 0) {
        this.moving.set(undefined);
      }
      this.done();
    }
  }

  /** The sheet of a field: a sheet on a phone, a centred dialog on a tablet. */
  protected async open(row: ShownBrewField): Promise<void> {
    const sheet = await this.modalController.create({
      component: BrewFieldSheetComponent,
      cssClass: 'bq-sheet',
      ...(this.tabletLayout.tablet()
        ? {}
        : { breakpoints: [0, 1], initialBreakpoint: 1 }),
      componentProps: { list: this, key: row.key },
    });
    await sheet.present();
    await sheet.onWillDismiss();
    // Back on the row of the field, wherever it moved to.
    afterNextRender(
      () =>
        this.host
          .querySelector<HTMLElement>(`#brew-field-${row.key} .open`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  private done(): void {
    this.version.update((version) => version + 1);
    this.changed.emit();
  }

  private t(key: string, params?: object): string {
    return this.translate.instant(key, params) as string;
  }
}
