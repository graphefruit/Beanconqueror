import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';

import { IonSearchbar, ModalController } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { CARD_GROUP_NAMES } from '../../../interfaces/parameter/iCardLevel';
import { announceHits, hitsText } from '../../../services/a11y/announce-hits';
import {
  focusWhenShown,
  keepInPlace,
} from '../../../services/a11y/focus-when-shown';
import { appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { CardParam } from '../../../stores/brews/brew-card-rules';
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
import { TakeOver } from '../../../stores/brews/brew-takeover-rules';
import { ReorderMove } from '../../reorder-buttons/reorder-buttons.component';
import { openSheet } from '../../ui/sheet/open-sheet';
import {
  ToggleListComponent,
  ToggleListRow,
} from '../../ui/toggle-list/toggle-list.component';
import { brewCardViews } from '../brew-card-levels/brew-card-levels.component';
import {
  BrewFieldSheetComponent,
  ON_CARD_ROLE,
} from '../brew-field-sheet/brew-field-sheet.component';
import {
  BrewParametersChange,
  CustomParameterEditor,
  CustomParameters,
  injectTakeOver,
  takeOverChange,
} from '../custom-parameter-editor';
import { ShownChanges } from '../shown-changes';
import { isBrewQuantityFixed } from '../shown-style';

/** A row as the list shows it. */
export interface ShownBrewField extends BrewFieldRow {
  /** The translated name, with the second name after a slash. */
  readonly name: string;
  /** What else is set for it: "preset · card from standard". */
  readonly hint: string;
  /** Shown in its place while the field is out of the form. */
  readonly hintOff?: string;
  /** What `hint` was before the method had own fields; its place is kept. */
  readonly hintRoom?: string;
  /** The name of the row for screen readers: name and hint. */
  readonly say: string;
}

/** What the sheet of a field reads and changes through the list. */
export interface BrewFieldSheetHost {
  rows(): readonly ShownBrewField[];
  /** A new brew starts from an earlier one. */
  starts(): boolean;
  switchInForm(key: string, on: boolean): Promise<void>;
  switchTaken(
    entry: 'fresh' | 'repeated',
    key: BrewOrderField,
    on: boolean,
  ): Promise<void>;
  switchNoteOnCard(on: boolean): Promise<void>;
  move(move: ReorderMove): Promise<void>;
}

let nextId = 0;

/**
 * All fields of a method as one list in the order of the brew form: whether
 * each is in the form, a handle to drag it, and what else is set for it. A tap
 * on the row opens its sheet with all of that and the moves without dragging.
 * A search above shows the fields it finds, by their name or another word for
 * them, which cannot be dragged.
 */
@Component({
  selector: 'app-brew-field-list',
  templateUrl: './brew-field-list.component.html',
  styleUrl: './brew-field-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonSearchbar,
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

  /** The fields of the template open over those of a method, so both lists are on the page. */
  protected readonly idPrefix = `brew-fields-${nextId++}-`;
  protected readonly headId = `${this.idPrefix}head`;
  private readonly editor = new CustomParameterEditor();
  private readonly takeOverOf = injectTakeOver();
  private readonly changes = new ShownChanges(() => this.changed.emit());
  private readonly card = brewCardViews({
    data: this.data,
    version: this.version,
    changes: this.changes,
    editor: this.editor,
  });
  /**
   * The order of the last move while moves are still being written, one after
   * the other: a write that is done must not show an older order meanwhile.
   */
  private readonly moving = signal<readonly BrewOrderField[] | undefined>(
    undefined,
  );
  private writes = 0;
  /** What a new and a repeated brew take over with these fields. */
  private readonly takes = computed((): TakeOver => {
    this.changes.count();
    this.version();
    return this.takeOverOf(this.data());
  });
  private readonly read = computed(() => {
    this.changes.count();
    this.version();
    const data = this.data();
    return brewFieldRows(
      data,
      isBrewQuantityFixed(data),
      this.takes(),
      data instanceof Preparation && data.use_custom_parameters,
    );
  });
  /** The fields that were only for an espresso since the list is open: their rows keep the room. */
  private readonly wereEspressoOnly = linkedSignal<
    readonly BrewFieldRow[],
    ReadonlySet<string>
  >({
    source: this.read,
    computation: (rows, before) =>
      new Set([
        ...(before?.value ?? []),
        ...rows.filter((row) => row.espressoOnly).map((row) => row.key),
      ]),
  });
  /** The shown rows: moved at once, read again once all moves are done. */
  public readonly rows = computed<readonly ShownBrewField[]>(() => {
    const rows = this.read().map((row) => this.shown(row));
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
  public readonly starts = computed(() => this.takes().starts);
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
      hintOff: row.hintOff,
      hintRoom: row.hintRoom,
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
    const set = this.setFor(row);
    const hintOff = this.t('FIELDS_ROW_OUT');
    const switched = !row.always && !row.formLocked;
    return {
      ...row,
      name,
      hint: set.join(' · '),
      ...(switched ? { hintOff } : {}),
      ...(this.wereEspressoOnly().has(row.key) && !row.espressoOnly
        ? {
            hintRoom: this.setFor({ ...row, espressoOnly: true }).join(' · '),
          }
        : {}),
      say: [name, ...(switched && !row.inForm ? [hintOff] : set)].join(', '),
    };
  }

  /** What is set for a field, as it counts while the field is in the form. */
  private setFor(row: BrewFieldRow): string[] {
    if (row.formLocked) {
      return [this.t('FIELDS_NOT_ESPRESSO')];
    }
    const { cardLevel } = row;
    const parts = [
      row.espressoOnly && this.t('FIELDS_DRIP_TEMPLATE'),
      this.starts() && row.fresh?.on && this.t('PREPARATION_FIELDS_PREFILLED'),
      cardLevel &&
        cardLevel !== 'none' &&
        this.t(
          cardLevel === 'detailed'
            ? 'FIELDS_CARD_DETAILED'
            : 'FIELDS_CARD_FROM',
          { level: this.t(CARD_GROUP_NAMES[cardLevel]) },
        ),
      row.repeated?.on === false && this.t('FIELDS_NOT_REPEATED'),
    ].filter((part): part is string => !!part);
    return parts.length > 0 || row.always ? parts : [this.t('FIELDS_ROW_IN')];
  }

  public switchInForm(key: string, on: boolean): Promise<void> {
    keepInPlace(this.host.querySelector(`#${this.idPrefix}${key}`));
    return this.change({ manage_parameters: { [key]: on } });
  }

  public switchTaken(
    entry: 'fresh' | 'repeated',
    key: BrewOrderField,
    on: boolean,
  ): Promise<void> {
    return this.change(takeOverChange(this.data(), entry, key, on));
  }

  public switchNoteOnCard(on: boolean): Promise<void> {
    return this.change({ visible_list_view_parameters: { note: on } });
  }

  private async change(change: BrewParametersChange): Promise<void> {
    await this.changes.show(this.editor.change(this.data(), change));
    this.changes.changed();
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
    await this.changes.show(
      this.editor.reorder(data, order).finally(() => {
        if (--this.writes === 0) {
          this.moving.set(undefined);
        }
      }),
    );
    this.changes.changed();
  }

  /**
   * The sheet of a field: a sheet on a phone, a centred dialog on a tablet. It can lead on
   * to the sheet of its value on the card.
   */
  protected async open(key: string): Promise<void> {
    await this.changes.inSheet(async () => {
      const { role } = await openSheet(this.modalController, {
        component: BrewFieldSheetComponent,
        props: { list: this, key },
        tablet: this.tabletLayout.tablet(),
      });
      if (role === ON_CARD_ROLE) {
        await this.card.open(key as CardParam);
      }
    });
    // Back on the row of the field, wherever it moved to.
    afterNextRender(
      () =>
        focusWhenShown(
          this.host.querySelector<HTMLElement>(`#${this.idPrefix}${key} .open`),
        ),
      { injector: this.injector },
    );
  }
}
