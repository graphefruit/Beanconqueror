import { NgTemplateOutlet } from '@angular/common';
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
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonIcon,
  IonModalToken,
  IonTextarea,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  chevronDownOutline,
  trashOutline,
  warningOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import {
  ChoiceRowsComponent,
  ChoiceRowsOption,
} from '../../../components/ui/choice-rows/choice-rows.component';
import {
  ChoiceOption,
  ChoiceSheetComponent,
  openChosen,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { FieldRowComponent } from '../../../components/ui/field-row/field-row.component';
import { footFlowsOf } from '../../../components/ui/page-foot/page-foot';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import {
  setSheetDismissible,
  SheetHeadComponent,
} from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { SwitchRowComponent } from '../../../components/ui/switch-row/switch-row.component';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../../enums/beans/beanFreezingStorage';
import { IBean } from '../../../interfaces/bean/iBean';
import {
  focusAfterRender,
  focusWhenShown,
} from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  pickedDateValue,
  VALUE_PICKER_PORT,
} from '../../../services/ports/value-picker-port';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UILog } from '../../../services/uiLog';
import {
  BeanFreezeCommands,
  Frozen,
} from '../../../stores/beans/bean-freeze-commands';
import {
  bagHoldsMore,
  firstSize,
  FreezeEnd,
  freezeEnd,
  FreezeMode,
  freezeRest,
  FreezeSize,
  freezeTotals,
  nextSize,
  portionsBlocked,
} from '../../../stores/beans/bean-freeze-rules';
import { gramsText } from '../../../stores/beans/bean-page-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { AppClock } from '../../../stores/core/app-clock';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { dayText } from '../../../stores/core/value-text';
import { announceStep } from '../../settings/group/open-choice';
import { BeanPhotoCopies } from './bean-photo-copies';

/** Closed with this role after freezing, with a `FreezeAnswer`. */
export const FROZEN_ROLE = 'frozen';
/** Closed with this role by "Archive empty bag". */
export const ARCHIVE_ROLE = 'archive';

export interface FreezeAnswer {
  readonly frozen: Frozen;
  /** The photos copied for the portions. */
  readonly photos: readonly string[];
}

interface SizeRow extends FreezeSize {
  /** Stable for the list, as sizes come and go. */
  readonly id: number;
}

const STORAGES: readonly ChoiceOption<string>[] = Object.keys(
  BEAN_FREEZING_STORAGE_ENUM,
).map((key) => ({ value: key, label: `BEAN_FREEZING_STORAGE_TYPE_${key}` }));

const MAX_PORTIONS = 999;

const END_KEYS: Record<FreezeEnd, string> = {
  rest: 'BEAN_FREEZE_REST_STAYS',
  archive: 'BEAN_FREEZE_THEN_ARCHIVE',
  emptied: 'BEAN_FREEZE_THEN_EMPTY',
  gone: 'BEAN_FREEZE_THEN_GONE',
};

/**
 * "Freeze Kiambu AA": the bag in portions, each with a frozen id of its own,
 * or whole. Nothing is stored before the main button, which stores all with
 * one save; when that fails the sheet stays open and nothing has changed.
 */
@Component({
  selector: 'app-bean-freeze-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    SheetEdgeComponent,
    SheetHeadComponent,
    ChoiceRowsComponent,
    StepperComponent,
    SwitchRowComponent,
    FieldRowComponent,
    IonButton,
    IonContent,
    IonFooter,
    IonIcon,
    IonTextarea,
  ],
  templateUrl: './bean-freeze-sheet.component.html',
  styleUrl: './bean-freeze-sheet.component.scss',
})
export class BeanFreezeSheetComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly valuePicker = inject(VALUE_PICKER_PORT);
  private readonly commands = inject(BeanFreezeCommands);
  private readonly photoCopies = inject(BeanPhotoCopies);
  private readonly usage = inject(BeanUsageStore).usage;
  private readonly clock = inject(AppClock);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  protected readonly language = appLanguage();
  private readonly text = appText();
  protected readonly say = announceStep();

  public readonly bean = input.required<DeepReadonly<IBean>>();

  protected readonly maxPortions = MAX_PORTIONS;

  private readonly foot = viewChild<ElementRef<HTMLElement>>('foot');
  /** A foot that would leave too little of the sheet scrolls with it. */
  protected readonly footFlows = footFlowsOf(
    () => this.foot()?.nativeElement,
    false,
  );

  private nextId = 0;

  protected readonly rest = computed(() =>
    freezeRest(
      this.bean().weight,
      (this.usage().get(this.bean().config.uuid) ?? NO_USAGE).grams,
    ),
  );
  private readonly brews = computed(
    () => (this.usage().get(this.bean().config.uuid) ?? NO_USAGE).brews,
  );
  protected readonly block = computed(() =>
    portionsBlocked(this.bean().weight, this.rest()),
  );
  protected readonly mode = linkedSignal<FreezeMode>(() =>
    this.block() ? 'whole' : 'portions',
  );
  protected readonly sizes = signal<readonly SizeRow[]>([]);
  protected readonly date = signal(new Date(this.clock.now()).toISOString());
  /** Of the whole bag or the first size; each further size has its own. */
  private readonly storage = linkedSignal(() => {
    const stored = this.bean().frozenStorageType as string | undefined;
    return stored && stored in BEAN_FREEZING_STORAGE_ENUM
      ? (stored as BEAN_FREEZING_STORAGE_ENUM)
      : BEAN_FREEZING_STORAGE_ENUM.UNKNOWN;
  });
  protected readonly note = linkedSignal(() => this.bean().frozenNote ?? '');
  protected readonly copyPhotos = signal(false);
  protected readonly saving = signal(false);

  protected readonly portions = computed(() => this.mode() === 'portions');
  private readonly totals = computed(() =>
    freezeTotals(this.sizes(), this.rest()),
  );
  protected readonly hasPhotos = computed(
    () => (this.bean().attachments?.length ?? 0) > 0,
  );

  protected readonly title = computed(() =>
    this.text('BEAN_FREEZE_TITLE', { name: this.bean().name }),
  );
  protected readonly subtitle = computed(() => {
    const block = this.block();
    if (block === 'noWeight') {
      return this.text('BEAN_FREEZE_NO_WEIGHT');
    }
    return block
      ? ''
      : this.text('BEAN_FREEZE_LEFT', { grams: this.grams(this.rest()) });
  });

  protected readonly modes = computed<readonly ChoiceRowsOption<FreezeMode>[]>(
    () => {
      const block = this.block();
      return [
        {
          value: 'portions',
          label: this.text('BEAN_FREEZE_PORTIONS'),
          hint: this.text(
            block === 'noWeight'
              ? 'BEAN_FREEZE_PORTIONS_NO_WEIGHT'
              : block === 'empty'
                ? 'BEAN_FREEZE_PORTIONS_EMPTY'
                : 'BEAN_FREEZE_PORTIONS_HINT',
          ),
          disabled: !!block,
        },
        { value: 'whole', label: this.text('BEAN_FREEZE_WHOLE') },
      ];
    },
  );

  /** Portions of several sizes can lie in different things, each asks for its own. */
  protected readonly storagePerSize = computed(
    () => this.portions() && this.sizes().length > 1,
  );

  protected readonly sizeRows = computed(() =>
    this.sizes().map((size, index, { length }) => {
      const ofSize = (key: string) =>
        this.text(pluralKey(key, size.count, this.language()), {
          count: size.count,
          grams: this.grams(size.grams),
          sizeNumber: index + 1,
          sizeCount: length,
        });
      const name = ofSize('BEAN_FREEZE_SIZE');
      return {
        ...size,
        name,
        // Two sizes may be alike, packed in different things.
        said:
          length > 1 ? ofSize('BEAN_FREEZE_SIZE_GROUP_SCREEN_READER') : name,
        storageSheet: ofSize('BEAN_FREEZE_STORAGE_SHEET_SCREEN_READER'),
        storageText: this.storageName(size.storage ?? this.storage()),
        remove: this.text('BEAN_FREEZE_REMOVE_SIZE', { size: name }),
      };
    }),
  );

  /** Below the sizes or the choice: what becomes of the bag, and its age. */
  protected readonly after = computed(() => {
    // A bag brewed empty no longer ages; it stays a bean with its brews.
    const block = this.block();
    const ages = block === 'empty' ? '' : this.text('BEAN_FREEZE_AGES');
    if (!this.portions()) {
      const brews = this.brews();
      const keeps =
        brews > 0 && block !== 'noWeight'
          ? this.text(
              pluralKey('BEAN_FREEZE_WHOLE_KEEPS', brews, this.language()),
              { count: brews },
            )
          : '';
      return [keeps, ages].filter((part) => part !== '').join(' ');
    }
    const left = this.totals().left;
    if (left < 0) {
      return ages;
    }
    const end = freezeEnd(left, this.brews(), bagHoldsMore(this.bean()));
    return `${this.text(END_KEYS[end], { name: this.bean().name })} ${ages}`;
  });

  /** The line of the fixed foot: the sum, what is too much, or the way to the archive. */
  protected readonly line = computed<
    { kind: 'sum' | 'over' | 'archive'; text: string } | undefined
  >(() => {
    if (this.block() === 'empty') {
      return { kind: 'archive', text: this.text('BEAN_FREEZE_ARCHIVE_EMPTY') };
    }
    if (!this.portions()) {
      return undefined;
    }
    const { grams, left } = this.totals();
    return left < 0
      ? {
          kind: 'over',
          text: this.text('BEAN_FREEZE_OVER', { grams: this.grams(-left) }),
        }
      : {
          kind: 'sum',
          text: this.text('BEAN_FREEZE_TOTAL', {
            total: this.grams(grams),
            left: this.grams(left),
          }),
        };
  });

  protected readonly blocked = computed(
    () => this.portions() && (this.totals().left < 0 || !this.totals().count),
  );
  /** Why the button is held: the id of what describes it, or 'saving'; null when free. */
  protected readonly heldBy = computed(() => {
    if (this.saving()) {
      return 'saving';
    }
    return this.blocked() ? 'bean-freeze-line' : null;
  });
  protected readonly saveText = computed(() =>
    this.portions()
      ? this.text(
          pluralKey('BEAN_FREEZE_SAVE', this.totals().count, this.language()),
          { count: this.totals().count },
        )
      : this.text('BEAN_FREEZE_SAVE_WHOLE'),
  );

  protected readonly dateText = computed(() => {
    const at = moment(this.date());
    const day = dayText(
      at.unix(),
      {
        date: this.text('PREPARATION_LIST_DATE'),
        withYear: this.text('PREPARATION_LIST_DATE_YEAR'),
      },
      moment(this.clock.today()),
    ).shown;
    return at.isSame(moment(this.clock.today()), 'day')
      ? this.text('BEAN_FREEZE_TODAY', { date: day })
      : day;
  });
  protected readonly storageText = computed(() =>
    this.storageName(this.storage()),
  );

  public constructor() {
    addIcons({
      addOutline,
      chevronDownOutline,
      trashOutline,
      warningOutline,
    });
    // The sizes start from what is left, which the bean input gives.
    afterNextRender(() => {
      if (this.sizes().length === 0) {
        this.sizes.set([{ id: this.nextId++, ...firstSize(this.rest()) }]);
      }
      focusWhenShown(this.host.nativeElement.querySelector('h1'));
    });
  }

  protected setMode(mode: FreezeMode): void {
    this.mode.set(mode);
  }

  protected setCount(index: number, count: number | null): void {
    this.changeSize(index, { count: count ?? 1 });
  }

  protected setGrams(index: number, grams: number | null): void {
    this.changeSize(index, { grams: grams ?? 1 });
  }

  /** What a stepper says, followed by the line of the foot. */
  protected sayChange(message: string): void {
    this.say(`${message}. ${this.line()?.text ?? ''}`);
  }

  protected addSize(): void {
    this.sizes.update((sizes) => [
      ...sizes,
      {
        id: this.nextId++,
        ...nextSize(sizes, this.rest()),
        storage: this.storage(),
      },
    ]);
    this.say(this.text('BEAN_FREEZE_SIZE_ADDED'));
    this.focusAfter(() => {
      const heads = this.host.nativeElement.querySelectorAll('.size h2');
      return heads[heads.length - 1] as HTMLElement | undefined;
    });
  }

  protected removeSize(index: number): void {
    this.sizes.update((sizes) => sizes.filter((_, i) => i !== index));
    this.say(this.text('BEAN_FREEZE_SIZE_REMOVED'));
    this.focusAfter(() =>
      this.host.nativeElement.querySelector<HTMLElement>('.more'),
    );
  }

  protected async chooseDate(): Promise<void> {
    const picked = pickedDateValue(
      await this.valuePicker.pickDate(new Date(this.date())),
    );
    if (picked !== undefined) {
      this.date.set(picked);
    }
  }

  /** Of the size at `index`, 0 for the whole bag as well; `id` is its row. */
  protected async chooseStorage(id: string, index: number): Promise<void> {
    const chosen = await openChosen<string>(
      this.modalController,
      this.tabletLayout.tablet(),
      ChoiceSheetComponent,
      {
        title: this.text('BEAN_DATA_FROZEN_STORAGE_TYPE'),
        options: STORAGES,
        value: this.sizes()[index]?.storage ?? this.storage(),
      },
      this.storagePerSize() ? this.sizeRows()[index].storageSheet : undefined,
    );
    if (chosen !== undefined) {
      const storage = chosen as BEAN_FREEZING_STORAGE_ENUM;
      if (index === 0) {
        this.storage.set(storage);
      } else {
        this.changeSize(index, { storage });
      }
    }
    this.focusAfter(() =>
      this.host.nativeElement.querySelector<HTMLElement>(`#${id}`),
    );
  }

  protected setNote(event: Event): void {
    this.note.set(
      String((event as CustomEvent<{ value?: string }>).detail?.value ?? ''),
    );
  }

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }

  protected archiveEmpty(from: EventTarget | null): void {
    void closeSheet(from, undefined, ARCHIVE_ROLE);
  }

  /**
   * Stores the freezing. A blocked button stays focusable and says why
   * through the line it is described by.
   */
  protected async freeze(): Promise<void> {
    if (this.saving()) {
      return;
    }
    if (this.blocked()) {
      this.say(this.line()?.text ?? '');
      return;
    }
    this.saving.set(true);
    setSheetDismissible(this.hostModal, false);
    const answer = await this.store();
    setSheetDismissible(this.hostModal, true);
    this.saving.set(false);
    if (answer) {
      // The button may have been swapped for its held twin meanwhile.
      await closeSheet(this.host.nativeElement, answer, FROZEN_ROLE);
      return;
    }
    await this.uiAlert.showMessage(
      'BEAN_FREEZE_NOTHING_FROZEN',
      'CARE',
      undefined,
      true,
    );
  }

  private async store(): Promise<FreezeAnswer | undefined> {
    const portions = this.portions();
    let photos: string[][] = [];
    try {
      if (portions && this.copyPhotos() && this.hasPhotos()) {
        photos = await this.photoCopies.copies(
          this.bean().attachments,
          this.totals().count,
        );
      }
      const frozen = await this.commands.freeze(this.bean().config.uuid, {
        mode: this.mode(),
        sizes: this.sizes(),
        fields: {
          date: this.date(),
          storage: this.storage(),
          note: this.note(),
        },
        photos,
      });
      if (frozen) {
        return { frozen, photos: photos.flat() };
      }
    } catch (error) {
      this.uiLog.error('Freeze bean - Not stored', error);
    }
    await this.photoCopies.remove(photos.flat());
    return undefined;
  }

  private changeSize(index: number, change: Partial<FreezeSize>): void {
    this.sizes.update((sizes) =>
      sizes.map((size, i) => (i === index ? { ...size, ...change } : size)),
    );
  }

  private storageName(storage: BEAN_FREEZING_STORAGE_ENUM): string {
    return storage === BEAN_FREEZING_STORAGE_ENUM.UNKNOWN
      ? ''
      : this.text(`BEAN_FREEZING_STORAGE_TYPE_${storage}`);
  }

  private grams(value: number): string {
    return gramsText(value, this.language());
  }

  private focusAfter(target: () => HTMLElement | null | undefined): void {
    focusAfterRender(this.injector, target);
  }
}
