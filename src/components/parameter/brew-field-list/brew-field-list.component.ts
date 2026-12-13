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

import { IonItem, IonList, IonToggle, ModalController } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import {
  BrewOrderField,
  movedBrewFields,
  readBrewFieldOrder,
  withUnlistedInPlace,
} from '../../../stores/brews/brew-field-order-rules';
import {
  brewFieldCardCount,
  BrewFieldRow,
  brewFieldRows,
  brewFieldSheetChange,
  BrewFieldSheetSection,
} from '../../../stores/brews/brew-field-rows-rules';
import {
  CARD_FIELD_MAX,
  cardSwitch,
} from '../../../stores/core/card-field-rules';
import { ReorderMove } from '../../reorder-buttons/reorder-buttons.component';
import {
  ToggleListComponent,
  ToggleListRow,
} from '../../ui/toggle-list/toggle-list.component';
import { BrewFieldSheetComponent } from '../brew-field-sheet/brew-field-sheet.component';
import {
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

function isSheetSection(
  section: BrewParameterSection,
): section is BrewFieldSheetSection {
  return section !== 'manage_parameters';
}

/** What the sheet of a field reads and changes through the list. */
export interface BrewFieldSheetHost {
  rows(): readonly ShownBrewField[];
  /** How many values the user chose for the card. */
  cardCount(): number;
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
  selector: 'app-brew-field-list',
  templateUrl: './brew-field-list.component.html',
  styleUrl: './brew-field-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonList, IonItem, IonToggle, ToggleListComponent],
})
export class BrewFieldListComponent implements BrewFieldSheetHost {
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly injector = inject(Injector);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  public readonly data = input.required<CustomParameters>();
  /** Changes with every change of a method made beside the list. */
  public readonly version = input(0);
  /** A field was switched or moved; a method changes in place. */
  public readonly changed = output<void>();

  private readonly editor = new CustomParameterEditor();
  /** Counts the changes of a method, which keeps the same object. */
  private readonly changes = signal(0);
  private readonly espresso = computed(() => isBrewQuantityFixed(this.data()));
  /** The settings: the template of every method without fields of its own. */
  protected readonly template = computed(
    () => !(this.data() instanceof Preparation),
  );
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
    this.changes();
    this.version();
    const rows = brewFieldRows(
      this.data(),
      this.espresso(),
      this.template(),
    ).map((row) => this.shown(row));
    const order = this.moving();
    if (!order) {
      return rows;
    }
    const byKey = new Map(rows.map((row) => [row.key, row]));
    return order.flatMap((key): ShownBrewField[] => {
      const row = byKey.get(key);
      return row ? [row] : [];
    });
  });
  protected readonly cardMax = CARD_FIELD_MAX;
  public readonly cardCount = computed(() => {
    this.changes();
    this.version();
    return brewFieldCardCount(this.data(), this.espresso());
  });
  /** The rows as the one list shows them. */
  protected readonly listRows = computed(() =>
    this.rows().map((row): ToggleListRow => ({
      key: row.key,
      name: row.name,
      hint: row.hint,
      say: row.say,
      on: row.inForm,
      always: row.always,
      locked: row.formLocked,
      // A field out of the form keeps its place, its name grey.
      grey: !row.inForm,
    })),
  );
  /** "10 of 25 in the form". */
  protected readonly count = computed(() =>
    this.t('PREPARATION_FORM_FIELDS_COUNT', {
      count: this.rows().filter((row) => row.inForm).length,
      total: this.rows().length,
    }),
  );
  /** The switches for all fields, below the list. */
  protected readonly all = computed(() => {
    this.changes();
    this.version();
    const data = this.data();
    return {
      preset: data.manage_parameters.set_last_coffee_brew,
      repeat: data.repeat_coffee_parameters.repeat_coffee_active,
      // The bean age is a value of the card like the fields.
      beanAge: cardSwitch(
        data.visible_list_view_parameters.bean_age_by_brew_date,
        this.cardCount(),
      ),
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

  /**
   * Switches `key` of `section`, as the former tab of that set did; a switch
   * of the sheet of a field changes what follows from it as well.
   */
  public async toggle(
    key: string,
    section: BrewParameterSection,
    value: boolean,
  ): Promise<void> {
    const row = this.rows().find((each) => each.key === key);
    await this.editor.change(
      this.data(),
      row && isSheetSection(section)
        ? brewFieldSheetChange(row, section, value)
        : { [section]: { [key]: value } },
    );
    this.done();
  }

  /** The same move as a drag, made with the buttons of the sheet. */
  public async move({ from, to }: ReorderMove): Promise<void> {
    const data = this.data();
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
  protected async open(key: string): Promise<void> {
    const sheet = await this.modalController.create({
      component: BrewFieldSheetComponent,
      cssClass: 'bq-sheet',
      ...(this.tabletLayout.tablet()
        ? {}
        : { breakpoints: [0, 1], initialBreakpoint: 1 }),
      componentProps: { list: this, key },
    });
    await sheet.present();
    await sheet.onWillDismiss();
    // Back on the row of the field, wherever it moved to.
    afterNextRender(
      () =>
        this.host
          .querySelector<HTMLElement>(`#brew-field-${key} .open`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  private done(): void {
    this.changes.update((changes) => changes + 1);
    this.changed.emit();
  }

  private t(key: string, params?: object): string {
    return this.translate.instant(key, params) as string;
  }
}
