import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline, closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { storedOrReported } from '../../../classes/storedOrReported';
import { CellGridComponent } from '../../../components/ui/cell-grid/cell-grid.component';
import { largeTextOf } from '../../../components/ui/cell-grid/large-text';
import { CellComponent } from '../../../components/ui/cell/cell.component';
import {
  ChoiceOption,
  ChoiceSheetComponent,
  openChosen,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { FieldRowComponent } from '../../../components/ui/field-row/field-row.component';
import { HeadSaveComponent } from '../../../components/ui/head-save/head-save.component';
import { MoreRowComponent } from '../../../components/ui/more-row/more-row.component';
import { PiecesComponent } from '../../../components/ui/pieces/pieces.component';
import { RoastSwatchesComponent } from '../../../components/ui/roast-swatches/roast-swatches.component';
import { SegmentComponent } from '../../../components/ui/segment/segment.component';
import { openSheet } from '../../../components/ui/sheet/open-sheet';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { ROASTS_ENUM } from '../../../enums/beans/roasts';
import { focusWhenShown } from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  pickedDateValue,
  VALUE_PICKER_PORT,
} from '../../../services/ports/value-picker-port';
import { ScaleSwitch } from '../../../services/scale-switch.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIToast } from '../../../services/uiToast';
import { gramsText } from '../../../stores/beans/bean-page-rules';
import { weightLoss } from '../../../stores/beans/bean-rules';
import { BeanStore } from '../../../stores/beans/bean.store';
import { AppClock } from '../../../stores/core/app-clock';
import {
  numberText,
  positiveDecimal,
  typedNumberText,
} from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeviceState } from '../../../stores/devices/device-state';
import { roastUse } from '../../../stores/green-beans/green-bean-rules';
import { GreenBeanStore } from '../../../stores/green-beans/green-bean.store';
import {
  machineName,
  presetMachine,
} from '../../../stores/roasting-machines/roasting-machine-rules';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import {
  RoastCommands,
  RoastUndo,
} from '../../../stores/roasts/roast-commands';
import {
  RoastChange,
  roastEditOf,
} from '../../../stores/roasts/roast-edit-rules';
import {
  copiedCount,
  copyList,
  development,
  fillFromLast,
  frozenPart,
  greenFree,
  lastRoast,
  lastRoastTexts,
  newRoastDraft,
  roastDayText,
  RoastDraft,
  roastDraftOf,
  roastedBean,
} from '../../../stores/roasts/roast-rules';
import {
  leftRoastTime,
  parseRoastTime,
  roastTimeChecks,
  RoastTimeField,
  roastTimeText,
  typedRoastTime,
} from '../../../stores/roasts/roast-time-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { injectEquipmentForm } from '../../equipment/equipment-form';
import { MachinePickSheetComponent } from './machine-pick-sheet.component';
import { RoastCopySheetComponent } from './roast-copy-sheet.component';

type DraftText = Exclude<keyof RoastDraft, 'roast_range'>;
type Weighed = 'green_bean_weight' | 'weight';

const CATEGORIES: readonly ChoiceOption<string>[] = [
  { value: 'FILTER', label: 'BEAN_ROASTING_TYPE_FILTER' },
  { value: 'ESPRESSO', label: 'BEAN_ROASTING_TYPE_ESPRESSO' },
  { value: 'OMNI', label: 'BEAN_ROASTING_TYPE_OMNI' },
];

/** "Unknown" first and "Custom" last, as the app has always listed them. */
const ROAST_TYPES: readonly ChoiceOption<string>[] = Object.keys(
  ROASTS_ENUM,
).map((key) => ({ value: key, label: `ROAST_TYPE_${key}` }));

const NBSP = '\u00a0';
/** A dot between two plain texts, kept on the line of both: it never starts or ends a line. */
// A long message breaks behind it.
const DOT = `${NBSP}· `;

const TIME_LABELS: Readonly<Record<RoastTimeField, string>> = {
  roast_length: 'ROASTING_SECTION.BEAN.ROAST_LENGTH',
  first_crack_minute: 'ROASTING_SECTION.BEAN.FIRST_CRACK_MINUTE',
  second_crack_minute: 'ROASTING_SECTION.BEAN.SECOND_CRACK_MINUTE',
};

/**
 * The roast mask in the order of a roast: set up, measure, result. To
 * record, it starts from a green bean and saving creates the roasted bean
 * with what the copy list names. To edit, it shows only the roast data of a
 * roasted bean; machine, times and temperatures apply to all portions frozen
 * from the same roast. Nothing is written before "Save", which writes once;
 * closing with changes asks first.
 */
/** The line above the mask: the pieces of the bean, and the green bean left on a line below. */
interface RoastHead {
  readonly pieces: readonly string[];
  readonly rest: string;
}

@Component({
  selector: 'app-roast-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-large]': 'large()' },
  imports: [
    TranslatePipe,
    CellComponent,
    CellGridComponent,
    FieldRowComponent,
    MoreRowComponent,
    PiecesComponent,
    RoastSwatchesComponent,
    SegmentComponent,
    HeadSaveComponent,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonToolbar,
  ],
  styleUrl: './roast-form.component.scss',
  templateUrl: './roast-form.component.html',
})
export class RoastFormComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** At large text every row stands below its label. */
  protected readonly large = largeTextOf(() => this.host.nativeElement);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly beans = inject(BeanStore);
  private readonly greenBeans = inject(GreenBeanStore);
  private readonly machines = inject(RoastingMachineStore);
  private readonly settings = inject(SettingsStore);
  private readonly clock = inject(AppClock);
  private readonly deviceState = inject(DeviceState);
  private readonly commands = inject(RoastCommands);
  private readonly valuePicker = inject(VALUE_PICKER_PORT);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly language = appLanguage();
  private readonly text = appText();

  public static readonly COMPONENT_ID = 'roast-form';

  /** The green bean to record a roast of. */
  public readonly greenBeanUuid = input('');
  /** The roasted bean whose roast is edited. */
  public readonly beanUuid = input('');
  /** The mask is done, `true` when it saved. */
  public readonly closed = output<boolean>();

  protected readonly categories = CATEGORIES;
  /** Only the date format of the settings, so other settings do not redraw. */
  private readonly dateFormat = computed(
    () => this.settings.settings().date_format,
  );
  protected readonly editing = computed(() => this.beanUuid() !== '');
  protected readonly bean = computed(() =>
    this.beanUuid() ? this.beans.byUuid().get(this.beanUuid()) : undefined,
  );
  protected readonly greenBean = computed(() => {
    const uuid =
      this.greenBeanUuid() ||
      this.bean()?.bean_roast_information?.bean_uuid ||
      '';
    return this.greenBeans
      .entries()
      .find((greenBean) => greenBean.config.uuid === uuid);
  });
  private readonly last = computed(() =>
    this.editing()
      ? undefined
      : lastRoast(this.beans.entries(), this.greenBean()?.config.uuid),
  );
  private readonly lastTexts = computed(() =>
    lastRoastTexts(this.last()?.bean_roast_information, this.language()),
  );

  /** The draft as the stored data first gives it, once it is read. */
  private readonly start = computed(() => {
    if (
      !this.beans.isRead() ||
      !this.greenBeans.isRead() ||
      !this.machines.isRead()
    ) {
      return null;
    }
    return untracked(() => {
      const bean = this.bean();
      return bean
        ? roastDraftOf(bean, this.language())
        : newRoastDraft(
            new Date(this.clock.now()).toISOString(),
            presetMachine(
              this.beans.entries(),
              this.machines.entries(),
              this.greenBean()?.config.uuid ?? '',
            )?.uuid ?? '',
          );
    });
  });
  protected readonly draft = linkedSignal(
    () => this.start() ?? newRoastDraft('', ''),
  );
  /** Fields whose colon the app set while typing. */
  private readonly autoColon = signal<Partial<Record<RoastTimeField, boolean>>>(
    {},
  );
  /** Weights taken from the scale and not typed over since. */
  private readonly fromScale = signal<Partial<Record<Weighed, boolean>>>({});
  protected readonly moreShown = signal(false);

  private readonly equipment = injectEquipmentForm({
    initial: () => this.start(),
    current: () => (this.start() ? this.draft() : null),
    closed: this.closed,
  });
  protected readonly saving = this.equipment.saving;
  protected readonly saved = this.equipment.saved;

  /** The scale buttons only with a connected scale, as on the bean page. */
  protected readonly scaleShown = computed(() =>
    this.deviceState.scaleConnected(),
  );

  protected readonly machineName = computed(() => {
    const uuid = this.draft().roaster_machine;
    const machine = this.machines
      .entries()
      .find((entry) => entry.config.uuid === uuid);
    return machine
      ? machineName(machine, this.text('ROASTING_MACHINE_UNNAMED'))
      : '';
  });

  private readonly part = computed(() => {
    const bean = this.bean();
    return bean ? frozenPart(this.beans.entries(), bean) : null;
  });
  protected readonly parts = computed(() => this.part()?.parts ?? 0);

  private readonly green = computed(() =>
    positiveDecimal(this.draft().green_bean_weight, this.language()),
  );
  /** The green bean this roast may use, its own stored weight counted as free. */
  private readonly free = computed(() => {
    const greenBean = this.greenBean();
    if (!greenBean) {
      return null;
    }
    const used = roastUse(this.beans.entries(), greenBean.config.uuid).used;
    const own = this.bean()?.bean_roast_information?.green_bean_weight ?? 0;
    return greenFree(positiveDecimal(greenBean.weight), used, own);
  });
  private readonly rest = computed(() => {
    const free = this.free();
    return free === null ? null : Math.max(0, free - this.green());
  });

  protected readonly head = computed(() =>
    this.bean() ? this.editHead() : this.recordHead(),
  );

  protected readonly stockWarning = computed(() => {
    const free = this.free();
    return free !== null && this.green() > free
      ? this.text('ROAST_STOCK_OVER', { grams: this.grams(free) })
      : '';
  });
  /** "40 g of 120 g", "this portion only" of a frozen portion; the bag left open is no portion. */
  protected readonly portionPieces = computed(() => {
    const part = this.part();
    return part
      ? [
          this.text('ROAST_PORTION_OF', {
            grams: this.grams(this.green()),
            total: this.grams(part.green),
          }),
          ...(part.part ? [this.text('ROAST_PORTION_ONLY')] : []),
        ]
      : [];
  });
  protected readonly greenSource = computed(() =>
    this.fromScale().green_bean_weight ? this.text('ROAST_FROM_SCALE') : '',
  );
  protected readonly weightSource = computed(() =>
    this.fromScale().weight
      ? this.text('ROAST_FROM_SCALE')
      : this.editing()
        ? this.text('ROAST_WEIGHT_IS_BEAN')
        : '',
  );

  /** What to check at each time, as the cell shows it. */
  protected readonly checks = computed(() => {
    const draft = this.draft();
    const checks = roastTimeChecks({
      roast_length: draft.roast_length,
      first_crack_minute: draft.first_crack_minute,
      second_crack_minute: draft.second_crack_minute,
    });
    const said: Partial<Record<RoastTimeField, string>> = {};
    for (const [field, key] of Object.entries(checks) as [
      RoastTimeField,
      string,
    ][]) {
      said[field] = this.text(key, {
        label: this.text(TIME_LABELS[field]),
        time: roastTimeText(parseRoastTime(draft[field])),
      });
    }
    return said;
  });
  /**
   * The warnings of the mask in one line, said when one comes or goes. Fixed
   * texts without the typed values, so typing on is not said again.
   */
  protected readonly warningsSaid = computed(() => {
    const draft = this.draft();
    const checks = roastTimeChecks({
      roast_length: draft.roast_length,
      first_crack_minute: draft.first_crack_minute,
      second_crack_minute: draft.second_crack_minute,
    });
    return [
      this.stockWarning() ? this.text('ROAST_STOCK_OVER_SAID') : '',
      ...(Object.entries(checks) as [RoastTimeField, string][]).map(
        ([field, key]) =>
          this.text('ROAST_CHECK_SAID', {
            label: this.text(TIME_LABELS[field]),
            check: this.text(
              key === 'ROAST_CHECK_LONG' ? 'ROAST_CHECK_LONG_SAID' : key,
            ),
          }),
      ),
      this.overGreen() ? this.text('ROAST_OVER_GREEN') : '',
    ]
      .filter((text) => text)
      .join(' ');
  });
  protected readonly developmentText = computed(() => {
    const draft = this.draft();
    const shown = development(
      parseRoastTime(draft.roast_length),
      parseRoastTime(draft.first_crack_minute),
    );
    return shown
      ? `${roastTimeText(shown.seconds)}${DOT}${shown.percent}${NBSP}%`
      : '';
  });
  protected readonly lossText = computed(() => {
    const loss = weightLoss(
      this.green(),
      positiveDecimal(this.draft().weight, this.language()),
    );
    return loss === null
      ? ''
      : `${numberText(loss, this.language(), { max: 1 })}${NBSP}%`;
  });
  protected readonly overGreen = computed(
    () =>
      this.green() > 0 &&
      positiveDecimal(this.draft().weight, this.language()) > this.green(),
  );
  /** "More than the green bean weight (120 g) – please check." */
  protected readonly overGreenText = computed(() =>
    this.text('ROAST_OVER_GREEN', { grams: this.grams(this.green()) }),
  );

  /** "9:40", "212 °C", "First Crack 7:55", "196 °C" of the last roast. */
  protected readonly lastPieces = computed(() => {
    const last = this.lastTexts();
    if (!last) {
      return [];
    }
    const degrees = (temperature: string) =>
      temperature && `${temperature}${NBSP}°C`;
    const [crack, ...rest] = [
      last.first_crack_minute,
      degrees(last.first_crack_temperature),
    ].filter((text) => text);
    return [
      last.roast_length,
      degrees(last.drop_temperature),
      crack && this.text('ROAST_LAST_FIRST_CRACK', { values: crack }),
      ...rest,
    ].filter((text) => text);
  });

  protected readonly dateText = computed(() =>
    this.date(this.draft().roastingDate),
  );
  protected readonly roastTypeLabel = computed(() => {
    const roast = this.draft().roast;
    return roast && roast !== 'UNKNOWN' ? `ROAST_TYPE_${roast}` : '';
  });
  protected readonly degreeText = computed(() =>
    this.draft().roast_range
      ? typedNumberText(this.draft().roast_range, this.language())
      : '',
  );

  private readonly newBean = computed(() => {
    const greenBean = this.greenBean();
    return greenBean
      ? roastedBean(greenBean, this.draft(), this.language())
      : undefined;
  });
  protected readonly copyRows = computed(() => {
    const bean = this.newBean();
    const language = this.language();
    return bean
      ? copyList(bean, {
          date: (date) => this.date(date),
          grams: (grams) => this.grams(grams),
          number: (value) => typedNumberText(value, language),
        })
      : [];
  });
  /** The name of the green bean and how many values the roasted bean takes. */
  protected readonly copyPieces = computed(() => {
    const count = copiedCount(this.copyRows());
    return [
      this.greenBean()?.name ?? '',
      this.text(pluralKey('ROAST_BECOMES_COUNT', count, this.language()), {
        count,
      }),
    ].filter((text) => text);
  });
  protected readonly measureTitle = computed(() =>
    this.parts()
      ? this.text(
          pluralKey('ROAST_FOR_ALL_PARTS', this.parts(), this.language()),
          { count: this.parts() },
        )
      : '',
  );

  /** One function per time field: the cell shows its text at once as the app sets it. */
  protected readonly timeFormat: Readonly<
    Record<RoastTimeField, (typed: string) => string>
  > = {
    roast_length: (typed) => this.typedTime('roast_length', typed),
    first_crack_minute: (typed) => this.typedTime('first_crack_minute', typed),
    second_crack_minute: (typed) =>
      this.typedTime('second_crack_minute', typed),
  };

  public constructor() {
    addIcons({
      chevronDownOutline,
      closeOutline,
    });
    // With two scales one is connected for weighing beans when none is.
    inject(ScaleSwitch).forBeans();
  }

  /** "×", Android back and Escape: asks first when something changed. */
  public close(): Promise<void> {
    return this.equipment.guard.confirmDismiss();
  }

  protected set(field: DraftText, value: string): void {
    this.draft.update((draft) => ({ ...draft, [field]: value }));
    if (field === 'green_bean_weight' || field === 'weight') {
      this.fromScale.update((from) => ({ ...from, [field]: false }));
    }
  }

  protected setDegree(degree: number): void {
    this.draft.update((draft) => ({ ...draft, roast_range: degree }));
  }

  protected setCategory(category: string | null): void {
    this.set('bean_roasting_type', category ?? '');
  }

  private typedTime(field: RoastTimeField, typed: string): string {
    const time = typedRoastTime(typed, !!this.autoColon()[field]);
    this.autoColon.update((auto) => ({ ...auto, [field]: time.autoColon }));
    return time.text;
  }

  /** Once a time is left it shows as m:ss, "8" as 8:00. */
  protected leftTime(field: RoastTimeField): void {
    this.set(field, leftRoastTime(this.draft()[field]));
    this.autoColon.update((auto) => ({ ...auto, [field]: false }));
  }

  protected weigh(field: Weighed): void {
    const grams =
      Math.round((this.deviceState.scale()?.getWeight() ?? 0) * 10) / 10;
    this.set(field, grams > 0 ? typedNumberText(grams, this.language()) : '');
    this.fromScale.update((from) => ({ ...from, [field]: grams > 0 }));
  }

  /** The sheet of the machines; a new one added there is chosen as well. */
  protected async chooseMachine(): Promise<void> {
    const chosen = await openChosen<string>(
      this.modalController,
      this.tabletLayout.tablet(),
      MachinePickSheetComponent,
      {
        chosen: this.draft().roaster_machine,
        greenBeanUuid: this.greenBean()?.config.uuid ?? '',
      },
    );
    if (chosen !== undefined) {
      this.set('roaster_machine', chosen);
    }
    this.focus('#roast-form-machine');
  }

  protected async chooseDate(): Promise<void> {
    const picked = pickedDateValue(
      await this.valuePicker.pickDate(new Date(this.draft().roastingDate)),
    );
    if (picked) {
      this.set('roastingDate', picked);
    }
    this.focus('#roast-form-date');
  }

  protected async chooseRoastType(): Promise<void> {
    const chosen = await openChosen<string>(
      this.modalController,
      this.tabletLayout.tablet(),
      ChoiceSheetComponent,
      {
        title: this.text('BEAN_DATA_ROAST_NAME_TYPE'),
        options: ROAST_TYPES,
        value: this.draft().roast,
      },
    );
    if (chosen !== undefined) {
      this.set('roast', chosen);
    }
    this.focus('#roast-form-type');
  }

  protected async showCopyList(): Promise<void> {
    await openSheet(this.modalController, {
      component: RoastCopySheetComponent,
      props: { rows: this.copyRows() },
      tablet: this.tabletLayout.tablet(),
    });
    this.focus('#roast-form-copy');
  }

  protected takeLast(): void {
    const last = this.lastTexts();
    if (!last) {
      return;
    }
    const fill = fillFromLast(this.draft(), last);
    this.draft.set(fill.draft);
    const language = this.language();
    const said = [
      fill.taken &&
        this.text(pluralKey('ROAST_LAST_TAKEN', fill.taken, language), {
          count: fill.taken,
        }),
      fill.kept &&
        this.text(pluralKey('ROAST_LAST_KEPT', fill.kept, language), {
          count: fill.kept,
        }),
    ].filter((text) => text);
    const message = said.join(DOT) || this.text('ROAST_LAST_ALREADY');
    if (fill.taken) {
      void this.uiToast.showInfoToast(message, false);
    } else {
      void this.uiToast.showNoteToast(message, false);
    }
  }

  protected save(): Promise<void> {
    return this.equipment.run(() =>
      this.editing() ? this.saveEdit() : this.saveRecord(),
    );
  }

  private async saveRecord(): Promise<void> {
    const bean = this.newBean();
    if (!bean) {
      void this.uiToast.showErrorToast('ROAST_SOURCE_GONE');
      return;
    }
    // Before the save: the new roast then counts among the used ones.
    const message = this.savedMessage('ROAST_RECORDED');
    let uuid: string | undefined;
    const saved = await storedOrReported(this.uiAlert, async () => {
      uuid = await this.commands.record(bean);
      return uuid !== undefined;
    });
    if (!saved || !uuid) {
      return;
    }
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.ADD_FINISH,
      `${bean.name}_-`,
    );
    await this.equipment.leave(true);
    const recorded = uuid;
    void this.uiToast.showUndoToast(message).then(async (undo) => {
      if (undo) {
        await this.undoRecord(recorded);
      }
    });
  }

  private async undoRecord(uuid: string): Promise<void> {
    let undone = 'failed' as RoastUndo;
    const kept = await storedOrReported(this.uiAlert, async () => {
      undone = await this.commands.undoRecord(uuid);
      return undone !== 'failed';
    });
    if (undone === 'removed') {
      this.uiToast.announceUndone();
    } else if (kept) {
      void this.uiToast.showNoteToast('ROAST_UNDO_IN_USE');
    }
  }

  private async saveEdit(): Promise<void> {
    const bean = this.bean();
    const start = this.start();
    if (!bean || !start) {
      void this.uiToast.showErrorToast('ROAST_SOURCE_GONE');
      return;
    }
    const message = this.savedMessage(
      this.parts()
        ? pluralKey('ROAST_SAVED_PARTS', this.parts(), this.language())
        : 'ROAST_SAVED',
    );
    let changes: RoastChange[] | undefined;
    const saved = await storedOrReported(this.uiAlert, async () => {
      changes = await this.commands.editRoast(
        bean.config.uuid,
        roastEditOf(this.draft(), start, this.language()),
      );
      return changes !== undefined;
    });
    if (!saved || !changes) {
      return;
    }
    await this.equipment.leave(true);
    if (!changes.length) {
      return;
    }
    const written = changes;
    void this.uiToast.showUndoToast(message).then(async (undo) => {
      if (
        undo &&
        (await storedOrReported(this.uiAlert, () =>
          this.commands.undoEdit(written),
        ))
      ) {
        this.uiToast.announceUndone();
      }
    });
  }

  private recordHead(): RoastHead {
    const greenBean = this.greenBean();
    const free = this.free();
    return {
      pieces: greenBean
        ? [
            greenBean.name,
            this.text('ROAST_HEAD_GREEN'),
            ...(free === null
              ? []
              : [this.text('ROAST_HEAD_FREE', { grams: this.grams(free) })]),
          ]
        : [],
      rest: '',
    };
  }

  /** The roasted bean on the first line, the green bean left on the second. */
  private editHead(): RoastHead {
    const bean = this.bean();
    const part = this.part();
    const rest = this.rest();
    const day = roastDayText(bean?.roastingDate ?? '', this.language());
    return {
      pieces: [
        bean?.name ?? '',
        part?.part ? this.text('ROAST_HEAD_PART', { ...part }) : '',
        day ? this.text('ROAST_HEAD_ROASTED', { date: day }) : '',
      ].filter((text) => text),
      rest:
        rest === null
          ? ''
          : this.text('ROAST_HEAD_LEFT', { grams: this.grams(rest) }),
    };
  }

  /** What was saved, and the green bean left. */
  private savedMessage(key: string): string {
    const rest = this.rest();
    return [
      this.text(key, { count: this.parts() }),
      ...(rest === null
        ? []
        : [this.text('ROAST_HEAD_LEFT', { grams: this.grams(rest) })]),
    ].join(DOT);
  }

  private grams(grams: number): string {
    return gramsText(grams, this.language());
  }

  private date(date: string): string {
    return date ? moment(date).format(this.dateFormat() || 'DD.MM.YYYY') : '';
  }

  /** Back on the row a sheet was opened from. */
  private focus(selector: string): void {
    focusWhenShown(
      this.host.nativeElement.querySelector<HTMLElement>(selector),
    );
  }
}
