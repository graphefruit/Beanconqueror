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
  IonSearchbar,
  IonToggle,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { announceHits, hitsText } from '../../../services/a11y/announce-hits';
import { appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import {
  BrewOrderField,
  movedBrewFields,
  readBrewFieldOrder,
  withUnlistedInPlace,
} from '../../../stores/brews/brew-field-order-rules';
import {
  BrewFieldRow,
  brewFieldRows,
  brewFieldsMatching,
} from '../../../stores/brews/brew-field-rows-rules';
import { ReorderMove } from '../../reorder-buttons/reorder-buttons.component';
import { sheetFrame } from '../../ui/sheet/open-sheet';
import {
  ToggleListComponent,
  ToggleListRow,
} from '../../ui/toggle-list/toggle-list.component';
import { BrewFieldSheetComponent } from '../brew-field-sheet/brew-field-sheet.component';
import {
  BrewParameterSection,
  CustomParameterEditor,
  CustomParameters,
  injectTakeOver,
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
 * moves without dragging. A search above shows the fields it finds, by their
 * name or another word for them, which cannot be dragged. The switches for
 * all fields follow the list.
 */
@Component({
  selector: 'app-brew-field-list',
  templateUrl: './brew-field-list.component.html',
  styleUrl: './brew-field-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonList,
    IonItem,
    IonSearchbar,
    IonToggle,
    SearchbarNameDirective,
    ToggleListComponent,
  ],
})
export class BrewFieldListComponent implements BrewFieldSheetHost {
  private readonly modalController = inject(ModalController);
  private readonly t = appText();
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
  private readonly takeOverOf = injectTakeOver();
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
  /** What a new and a repeated brew take over with these fields. */
  private readonly takes = computed(() => {
    this.changes();
    this.version();
    return this.takeOverOf(this.data());
  });
  /** The shown rows: moved at once, read again once all moves are done. */
  public readonly rows = computed<readonly ShownBrewField[]>(() => {
    this.changes();
    this.version();
    const rows = brewFieldRows(
      this.data(),
      this.espresso(),
      this.takes(),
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
  protected readonly query = signal('');
  protected readonly searched = computed(() => this.query().trim());
  protected readonly found = computed(() =>
    brewFieldsMatching(this.rows(), this.searched(), this.t),
  );
  protected readonly noHits = computed(() =>
    this.t('FIELDS_NO_HITS', { query: this.searched() }),
  );
  /** The rows as the one list shows them. */
  protected readonly listRows = computed(() =>
    this.found().map((row): ToggleListRow => ({
      key: row.key,
      name: row.name,
      hint: row.hint,
      say: row.say,
      on: row.inForm,
      state: row.always
        ? this.t('PREPARATION_FIELDS_ALWAYS')
        : row.formLocked
          ? ''
          : undefined,
      // A field out of the form keeps its place, its name grey.
      grey: !row.inForm,
    })),
  );
  /** "10 of 25 in the form": those a brew has, whatever is switched on. */
  protected readonly count = computed(() =>
    this.t('PREPARATION_FORM_FIELDS_COUNT', {
      count: this.takes().inForm.length,
      total: this.rows().length,
    }),
  );
  /** The switches for all fields, below the list. */
  protected readonly all = computed(() => {
    this.changes();
    this.version();
    const data = this.data();
    // The bean age by brew date is a value of the card only: tab "Card".
    return {
      preset: data.manage_parameters.set_last_coffee_brew,
      repeat: data.repeat_coffee_parameters.repeat_coffee_active,
    };
  });

  public constructor() {
    const translate = inject(TranslateService);
    announceHits(
      () => this.query(),
      () => {
        if (this.searched() === '') {
          return undefined;
        }
        const count = this.found().length;
        return count === 0 ? this.noHits() : hitsText(translate, count);
      },
    );
  }

  private shown(row: BrewFieldRow): ShownBrewField {
    const label = this.t(row.label);
    const name = row.alias ? `${label} / ${this.t(row.alias)}` : label;
    const parts = [
      row.formLocked ? this.t('FIELDS_NOT_ESPRESSO') : '',
      row.prefilled ? this.t('PREPARATION_FIELDS_PREFILLED') : '',
      row.onCard ? this.t('PREPARATION_FIELDS_ON_CARD') : '',
      row.repeated ? this.t('PREPARATION_FIELDS_REPEATED') : '',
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
    const writing = this.editor.change(this.data(), {
      [section]: { [key]: value },
    });
    // Shown at once, as the switch has turned by itself: only a value that
    // changes back turns it back when the change was not stored.
    this.changes.update((changes) => changes + 1);
    await writing;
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
      ...sheetFrame(this.tabletLayout.tablet()),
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
}
