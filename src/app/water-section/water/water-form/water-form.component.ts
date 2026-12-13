import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  OnInit,
  output,
  signal,
} from '@angular/core';
import {
  form,
  FormField,
  provideSignalFormsConfig,
  requiredError,
  validate,
} from '@angular/forms/signals';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonModalToken,
  IonSearchbar,
  IonTextarea,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronForwardOutline,
  closeOutline,
  informationCircleOutline,
  waterOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../../../classes/storedOrReported';
import { Water } from '../../../../classes/water/water';
import { PhotoAddComponent } from '../../../../components/photo-add/photo-add.component';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import TrackContentImpression from '../../../../data/tracking/trackContentImpression/trackContentImpression';
import WATER_TRACKING from '../../../../data/tracking/waterTracking';
import { SearchbarNameDirective } from '../../../../directive/searchbar-name.directive';
import { WATER_TYPES } from '../../../../enums/water/waterTypes';
import { IWater } from '../../../../interfaces/water/iWater';
import {
  isBlank,
  RequiredFields,
} from '../../../../services/a11y/required-fields.service';
import { injectDiscardGuard } from '../../../../services/discardGuard/discard-guard';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { nameMatches } from '../../../../stores/core/name-match';
import { DeepReadonly } from '../../../../stores/core/read-only';
import {
  parseAmount,
  WATER_FIELD_LABELS,
  WATER_HARDNESS,
  WATER_MINERALS,
  WATER_UNIT_KEYS,
  WaterField,
  waterPartText,
  waterSubline,
} from '../../../../stores/waters/water-card-rules';
import { WaterCommands } from '../../../../stores/waters/water-commands';
import {
  amountTyped,
  newWaterUnits,
  savedWater,
  sharedUnit,
  UnitField,
  waterDraft,
  withUnit,
} from '../../../../stores/waters/water-form-rules';
import {
  hardnessFromIons,
  khAgainstSca,
} from '../../../../stores/waters/water-hardness-rules';
import {
  presetFields,
  WATER_PRESETS,
  WaterPreset,
} from '../../../../stores/waters/water-presets';
import { waterPicture } from '../../../../stores/waters/water-rules';
import { focusControl, whenShown } from '../../../settings/group/focus-setting';
import { openChoice } from '../../../settings/group/open-choice';
import { WaterWording } from '../water-wording';

/**
 * A value of the form (V4 K3): its name with the short name of hardness,
 * alkalinity and dissolved solids below it, the field and its unit as shown;
 * the field is named with the unit in words. The alkalinity tells where it
 * stands against the SCA recommendation.
 */
interface AmountRow {
  readonly field: WaterField;
  readonly id: string;
  readonly label: string;
  readonly short: string;
  /** The unit as shown; nothing while it is unknown. */
  readonly unit: string;
  /**
   * The name of the field, "Calcium, milligrams per litre", in an element
   * of its own: Ionic takes the names of a field once, so they point to
   * elements whose text follows the unit.
   */
  readonly nameId: string;
  readonly said: string;
  /** Where the alkalinity tells of the SCA recommendation; the others none. */
  readonly hintId: string | null;
  /** The text with its range "(40–75 ppm)" apart, which never breaks. */
  readonly hint: { readonly text: string; readonly range: string } | undefined;
}

/** "KH above … (40–75 ppm)" as the text and the range at its end. */
function apartRange(text: string): {
  readonly text: string;
  readonly range: string;
} {
  const match = /^(.*\S)\s+(\([^()]*\))$/su.exec(text);
  return match ? { text: match[1], range: match[2] } : { text, range: '' };
}

/**
 * A group of values (V4 K3): hardness and alkalinity, whose unit one row
 * chooses, listed with the dissolved solids, which are always ppm; or the
 * minerals, which stay in their unit, mg/l, named in the heading.
 */
interface UnitGroup {
  readonly key: 'hardness' | 'minerals';
  /** The heading as shown and as said: "Minerals · mg/L". */
  readonly title: { readonly shown: string; readonly said: string };
  /** Whether a row chooses the unit of the group. */
  readonly unitChoice: boolean;
  readonly fields: readonly UnitField[];
  readonly unitTitle: string;
  readonly unitId: string;
  /** The unit all share as shown, or that they differ. */
  readonly unit: string;
  /** "Unit of the hardness, ppm as calcium carbonate". */
  readonly unitSaid: string;
  readonly rows: readonly AmountRow[];
}

/** The groups of the form and the values each lists. */
const GROUPS = [
  {
    key: 'hardness',
    title: 'WATER_FORM_HARDNESS',
    unitTitle: 'WATER_FORM_UNIT_HARDNESS',
    rows: WATER_HARDNESS,
    fields: ['general_hardness', 'total_alkalinity'],
  },
  {
    key: 'minerals',
    title: 'WATER_MINERALS',
    // In mg/l: no unit to choose (V4 K3).
    unitTitle: '',
    rows: WATER_MINERALS,
    fields: WATER_MINERALS as readonly UnitField[],
  },
] as const;

/** The short names shown below the name of a value. */
const SHORT: Partial<Record<WaterField, string>> = {
  general_hardness: 'WATER_GH_SHORT',
  total_alkalinity: 'WATER_KH_SHORT',
  tds: 'WATER_TDS_SHORT',
};

/** A profile to start a new water from. */
interface PresetRow {
  readonly type: WATER_TYPES;
  readonly group: 'tww' | 'more';
  /** Within its group, without the maker. */
  readonly name: string;
  readonly line: string;
  /** Name and values in words, without "·" (Plan 2.19). */
  readonly said: string;
  readonly icon: string;
  readonly image?: string;
}

/**
 * New water, copy of a water and edit water in one form (V4 K3), in a modal
 * on a phone and beside the list on a wide tablet: in a modal it closes the
 * modal, elsewhere it says `closed`. A new water starts with the choice of a
 * profile, whose values it fills in; a custom one with the units of the
 * language. One row chooses the unit of each group of values. Closing with
 * changes asks first (DiscardGuard). Nothing is written before "Save", which
 * writes once and rewrites only the values that were changed.
 */
@Component({
  selector: 'app-water-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  providers: [
    // Ionic copies the ng- classes of a field into the ion- classes that show
    // its error text.
    provideSignalFormsConfig({
      classes: {
        'ng-invalid': (field) => field.state().invalid(),
        'ng-touched': (field) => field.state().touched(),
      },
    }),
  ],
  imports: [
    TranslatePipe,
    FormField,
    PhotoAddComponent,
    ThumbComponent,
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonInput,
    IonSearchbar,
    IonTextarea,
    IonToolbar,
    SearchbarNameDirective,
  ],
  // The fields look like those of the other equipment forms.
  styleUrls: [
    '../../../equipment/equipment-form.scss',
    './water-form.component.scss',
  ],
  templateUrl: './water-form.component.html',
})
export class WaterFormComponent implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  // Not `modal`: Ionic reserves that name on the component of a modal.
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly words = inject(WaterWording);
  private readonly requiredFields = inject(RequiredFields);
  private readonly waterCommands = inject(WaterCommands);
  private readonly uiImage = inject(UIImage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly chooseUnitOf = openChoice();

  public static readonly COMPONENT_ID = 'water-form';
  private static instances = 0;
  /** Ties names to fields, unique even with a second form on the page. */
  private readonly uid = `water-form-${++WaterFormComponent.instances}`;

  /** The form as a full screen modal, which guards its own closing. */
  public static async open(
    modalController: ModalController,
    props: {
      water?: DeepReadonly<IWater>;
      copyOf?: DeepReadonly<IWater>;
    },
  ): Promise<void> {
    const modal = await modalController.create({
      component: WaterFormComponent,
      id: WaterFormComponent.COMPONENT_ID,
      componentProps: props,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  /** The water to edit; none for a new one. */
  public readonly water = input<DeepReadonly<IWater> | undefined>(undefined);
  /** A new water that starts as a copy of this one, without its photos. */
  public readonly copyOf = input<DeepReadonly<IWater> | undefined>(undefined);
  /** The form is done, `true` when it saved. */
  public readonly closed = output<boolean>();

  /** Beside the list, below the title of the page. */
  protected readonly headingLevel = this.hostModal ? 1 : 2;
  protected readonly mode = computed<'new' | 'edit' | 'copy'>(() =>
    this.water() ? 'edit' : this.copyOf() ? 'copy' : 'new',
  );
  /** The profile a new water starts from; null for a custom water. */
  protected readonly preset = signal<WaterPreset | null | undefined>(undefined);
  /** A new water first chooses its profile. */
  protected readonly picking = computed(
    () => this.mode() === 'new' && this.preset() === undefined,
  );

  /** What "Save" writes onto: the stored water, the copy or a new one. */
  private readonly base = computed((): DeepReadonly<IWater> | undefined => {
    const stored = this.water();
    if (stored) {
      return stored;
    }
    const source = this.copyOf();
    if (source) {
      return {
        ...source,
        name: this.words.t('PREPARATION_FORM_COPY_NAME', { name: source.name }),
      };
    }
    const preset = this.preset();
    return preset
      ? Object.assign(new Water(), presetFields(preset), {
          name: this.words.t(`WATER_TYPE_${preset.type}`),
        })
      : undefined;
  });
  private readonly initialDraft = computed(() => {
    const base = this.base();
    return base
      ? waterDraft(base, this.words.language())
      : { ...waterDraft(undefined), ...newWaterUnits(this.words.language()) };
  });
  protected readonly draft = linkedSignal(() => this.initialDraft());
  protected readonly waterForm = form(this.draft, (path) => {
    // Only spaces are no name either.
    validate(path.name, ({ value }) =>
      isBlank(value()) ? requiredError() : undefined,
    );
  });
  /**
   * The photo field puts its photos on this entry. With the id of the stored
   * water it leaves the files of removed photos to the save, so a cancelled
   * form keeps them; a copy starts without photos, whose files are the
   * original's.
   */
  protected readonly photos = linkedSignal(() => {
    const entry = new Water();
    entry.config.uuid = this.water()?.config.uuid ?? '';
    entry.attachments = [...(this.water()?.attachments ?? [])];
    return entry;
  });

  private readonly guard = injectDiscardGuard({
    question: 'WATER_FORM_DISCARD_CONFIRM',
    changed: () =>
      JSON.stringify(this.draft()) !== JSON.stringify(this.initialDraft()) ||
      JSON.stringify(this.photos().attachments) !==
        JSON.stringify(this.water()?.attachments ?? []),
    close: () => this.leave(false),
  });

  protected readonly title = computed(() =>
    this.mode() === 'edit' ? 'WATER_FORM_EDIT' : 'WATER_FORM_NEW',
  );

  /** The search of the profiles (V4 K3). */
  protected readonly query = signal('');
  protected readonly presetCount = WATER_PRESETS.length;
  private readonly presetRows = computed((): PresetRow[] =>
    WATER_PRESETS.map((preset) => {
      const fields = Object.assign(new Water(), presetFields(preset));
      const tds = { value: preset.tds, unit: 'TDS' };
      const name = this.words.t(`WATER_TYPE_${preset.type}`);
      return {
        type: preset.type,
        group: preset.group,
        name:
          preset.group === 'tww'
            ? this.words.t(`WATER_TYPE_SHORT_${preset.type}`)
            : name,
        line: [
          ...waterSubline(fields, 0, this.words.shown()).map(waterPartText),
          `${this.words.t(WATER_FIELD_LABELS.tds)}\u00a0${this.words.amount(tds)}`,
        ].join(' · '),
        said: [
          name,
          ...waterSubline(fields, 0, this.words.said()).map(waterPartText),
          `${this.words.t(WATER_FIELD_LABELS.tds)} ${this.words.amountSaid(tds)}`,
        ].join(', '),
        ...waterPicture(preset.type),
      };
    }),
  );
  protected readonly customSaid = computed(
    () =>
      `${this.words.t('WATER_TYPE_ADD_CUSTOM')}, ${this.words.t('WATER_FORM_CUSTOM_HINT')}`,
  );
  /**
   * Third Wave Water, then the others, each with the profiles whose name
   * has a word starting with the search, and their number (V4 K3).
   */
  protected readonly presetGroups = computed(() => {
    const query = this.query();
    const found = this.presetRows().filter((row) =>
      nameMatches(this.words.t(`WATER_TYPE_${row.type}`), query),
    );
    return (['tww', 'more'] as const)
      .map((group) => {
        const rows = found.filter((row) => row.group === group);
        const title = this.words.t(
          group === 'tww'
            ? 'WATER_FORM_PROFILES_TWW'
            : 'WATER_FORM_PROFILES_MORE',
        );
        return {
          key: group,
          shown: `${title}\u00a0· ${this.words.number(rows.length)}`,
          said: this.words.t('WATER_FORM_PROFILES_SAY', {
            group: title,
            count: rows.length,
          }),
          rows,
        };
      })
      .filter((group) => group.rows.length > 0);
  });

  /** The unit of `key` as shown: nothing while it is unknown. */
  private unitShown(key: string): string {
    return WATER_UNIT_KEYS.includes(key) || key === 'TDS'
      ? this.words.unit(key)
      : '';
  }

  /** The unit of `key` in words, "unknown" while it is not known. */
  private unitHeard(key: string): string {
    return WATER_UNIT_KEYS.includes(key) || key === 'TDS'
      ? this.words.t(`WATER_UNIT_SAY_${key}`)
      : this.words.t('WATER_SECTION.WATER.WATER_UNIT.UNKNOWN');
  }

  private amountRow(field: WaterField): AmountRow {
    const draft = this.draft();
    const key = field === 'tds' ? 'TDS' : draft[`${field}_type`];
    const id = `${this.uid}-${field}`;
    const label = this.words.t(WATER_FIELD_LABELS[field]);
    const unit = this.unitShown(key);
    const sca =
      field === 'total_alkalinity'
        ? khAgainstSca({
            value: parseAmount(draft.total_alkalinity),
            unit: WATER_UNIT_KEYS.includes(key) ? key : undefined,
          })
        : undefined;
    const short = SHORT[field];
    return {
      field,
      id,
      label,
      short: short ? this.words.t(short) : '',
      unit,
      nameId: `${id}-name`,
      said: unit ? `${label}, ${this.unitHeard(key)}` : label,
      hintId: field === 'total_alkalinity' ? `${id}-hint` : null,
      hint: sca
        ? apartRange(
            this.words.t(
              sca === 'above' ? 'WATER_KH_ABOVE_SCA' : 'WATER_KH_BELOW_SCA',
            ),
          )
        : undefined,
    };
  }

  /** The general hardness from calcium and magnesium, as the button names it. */
  protected readonly calculated = computed(() => {
    const amount = hardnessFromIons(this.draft(), this.base()?.type);
    if (!amount) {
      return undefined;
    }
    return {
      ...amount,
      shown: this.words.t('WATER_FORM_HARDNESS_CALC', {
        value: this.words.amount(amount),
      }),
      said: this.words.t('WATER_FORM_HARDNESS_CALC_SAY', {
        value: this.words.amountSaid(amount),
      }),
    };
  });

  /** Hardness and dissolved solids, then the minerals in mg/l (V4 K3). */
  protected readonly sections = computed((): UnitGroup[] =>
    GROUPS.map((group) => {
      const unit = sharedUnit(this.draft(), group.fields);
      const mixed = this.words.t('WATER_FORM_UNIT_MIXED');
      const title = this.words.t(group.title);
      return {
        key: group.key,
        title:
          group.key === 'minerals'
            ? this.words.mineralsTitle(unit)
            : { shown: title, said: title },
        unitChoice: group.unitTitle !== '',
        fields: group.fields,
        unitTitle: group.unitTitle,
        unitId: `${this.uid}-${group.key}-unit`,
        unit:
          unit === undefined
            ? mixed
            : this.words.t(`WATER_SECTION.WATER.WATER_UNIT.${unit}`),
        unitSaid: group.unitTitle
          ? `${this.words.t(group.unitTitle)}, ${
              unit === undefined ? mixed : this.unitHeard(unit)
            }`
          : '',
        rows: group.rows.map((field) => this.amountRow(field)),
      };
    }),
  );

  public constructor() {
    addIcons({
      chevronForwardOutline,
      closeOutline,
      informationCircleOutline,
      waterOutline,
    });
    // Only when the form goes away or takes another water: beside the list
    // it stays on a tab change even after "discard", and may still be saved.
    // A saved photo is kept, as a stored entry refers to it.
    effect((onCleanup) => {
      const photos = this.photos();
      onCleanup(() => void this.uiImage.deleteAddedPhotos(photos));
    });
    // In a modal, Ionic moves the focus to the modal once it is presented;
    // beside the list nothing does, so the form that took the place of the
    // detail is read from its title.
    afterNextRender(() => {
      if (!this.hostModal) {
        void this.focusTitle();
      }
    });
  }

  public ngOnInit(): void {
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      this.water() ? WATER_TRACKING.ACTIONS.EDIT : WATER_TRACKING.ACTIONS.ADD,
    );
  }

  private async focusTitle(): Promise<void> {
    const title =
      this.host.nativeElement.querySelector<HTMLElement>('#water-form-title');
    if (title) {
      await whenShown(title);
      title.focus();
    }
  }

  /** "×", Android back and Escape: asks first when something changed. */
  public close(): Promise<void> {
    return this.guard.confirmDismiss();
  }

  /** Beside the list: whether another water may replace the form. */
  public confirmLeave(): Promise<boolean> {
    return this.guard.confirmLeave();
  }

  protected search(event: CustomEvent<{ value?: string | null }>): void {
    this.query.set(event.detail.value ?? '');
  }

  /** A profile, or custom water (null): the form with its values. */
  protected pick(type: WATER_TYPES | null): void {
    this.preset.set(
      WATER_PRESETS.find((preset) => preset.type === type) ?? null,
    );
    afterNextRender(() => void this.focusTitle(), {
      injector: this.injector,
    });
  }

  /**
   * The unit of every value of `group`, chosen in a sheet that names each
   * unit in words, too. Values whose units differ keep theirs until one is
   * chosen; the value is not converted, as before.
   */
  protected async chooseUnit(group: UnitGroup): Promise<void> {
    const chosen = await this.chooseUnitOf(
      this.words.t(group.unitTitle),
      ['UNKNOWN', ...WATER_UNIT_KEYS].map((unit) => ({
        value: unit,
        label: this.words.t(`WATER_SECTION.WATER.WATER_UNIT.${unit}`),
        hint: unit === 'UNKNOWN' ? undefined : this.unitHeard(unit),
      })),
      sharedUnit(this.draft(), group.fields),
    );
    if (chosen !== undefined) {
      this.draft.update((draft) => withUnit(draft, group.fields, chosen));
    }
    this.host.nativeElement
      .querySelector<HTMLElement>(`#${group.unitId}`)
      ?.focus();
  }

  /**
   * Writes the calculated general hardness into its field, the only one it
   * changes, with mg/l where it had no unit, and offers to take both back.
   */
  protected async takeCalculated(): Promise<void> {
    const calc = this.calculated();
    if (!calc) {
      return;
    }
    const { general_hardness, general_hardness_type } = this.draft();
    const written = amountTyped(calc.value, this.words.language());
    this.draft.update((draft) => ({
      ...draft,
      general_hardness: written,
      general_hardness_type: calc.unit,
    }));
    // The button is gone; the field it wrote keeps the focus.
    afterNextRender(
      () => {
        const field = this.host.nativeElement.querySelector<HTMLElement>(
          `#${this.uid}-general_hardness`,
        );
        if (field) {
          void focusControl(field);
        }
      },
      { injector: this.injector },
    );
    const undone = await this.uiToast.showUndoToast(
      'WATER_FORM_HARDNESS_TAKEN',
      {
        value: this.words.amount(calc),
      },
      {
        until: this.destroyRef,
        // Over the save bar, clear of the values just changed.
        above:
          this.host.nativeElement.querySelector<HTMLElement>('ion-footer') ??
          undefined,
      },
    );
    if (
      undone &&
      this.draft().general_hardness === written &&
      this.draft().general_hardness_type === calc.unit
    ) {
      this.draft.update((draft) => ({
        ...draft,
        general_hardness,
        general_hardness_type,
      }));
      this.uiToast.announceUndone();
    }
  }

  protected async save(): Promise<void> {
    if (this.waterForm.name().invalid()) {
      this.waterForm.name().markAsTouched();
      await this.requiredFields.report(this.host.nativeElement);
      return;
    }
    const stored = this.water();
    const fields = savedWater(this.draft(), stored, this.words.language());
    const attachments = [...this.photos().attachments];
    const saved = await storedOrReported(this.uiAlert, () =>
      stored
        ? this.waterCommands.edit({
            ...(structuredClone(stored) as IWater),
            ...fields,
            attachments,
          })
        : this.waterCommands.add(this.newWater(fields, attachments)),
    );
    if (!saved) {
      return;
    }
    if (stored) {
      await this.uiImage.deleteRemovedPhotos(this.photos());
      void this.uiToast.showInfoToast('TOAST_WATER_EDITED_SUCCESSFULLY');
      this.uiAnalytics.trackEvent(
        WATER_TRACKING.TITLE,
        WATER_TRACKING.ACTIONS.EDIT_FINISH,
      );
    } else {
      this.uiAnalytics.trackEvent(
        WATER_TRACKING.TITLE,
        WATER_TRACKING.ACTIONS.ADD_FINISH,
      );
      this.uiAnalytics.trackContentImpression(
        TrackContentImpression.STATISTICS_WATER_NAME,
        fields.name ?? '',
      );
      void this.uiToast.showInfoToast('TOAST_WATER_ADDED_SUCCESSFULLY');
    }
    await this.leave(true);
  }

  /** A new water: the profile or the copied water, with the form's fields. */
  private newWater(fields: Partial<IWater>, attachments: string[]): Water {
    const water = new Water();
    const source = this.base();
    if (source) {
      const values = structuredClone(source) as Partial<IWater>;
      delete values.config;
      Object.assign(water, values);
    }
    return Object.assign(water, fields, { attachments, finished: false });
  }

  private async leave(saved: boolean): Promise<void> {
    this.closed.emit(saved);
    await this.hostModal?.dismiss(undefined, saved ? 'saved' : 'closed');
  }
}
