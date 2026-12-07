import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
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
  IonTextarea,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronDownOutline,
  chevronForwardOutline,
  closeOutline,
  waterOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../../../classes/storedOrReported';
import { Water } from '../../../../classes/water/water';
import { PhotoAddComponent } from '../../../../components/photo-add/photo-add.component';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import TrackContentImpression from '../../../../data/tracking/trackContentImpression/trackContentImpression';
import WATER_TRACKING from '../../../../data/tracking/waterTracking';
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
import { DeepReadonly } from '../../../../stores/core/read-only';
import {
  WATER_FIELD_LABELS,
  WATER_HARDNESS,
  WATER_MINERALS,
  WATER_UNIT_KEYS,
  WaterField,
  waterSubline,
} from '../../../../stores/waters/water-card-rules';
import { WaterCommands } from '../../../../stores/waters/water-commands';
import {
  savedWater,
  UnitField,
  waterDraft,
} from '../../../../stores/waters/water-form-rules';
import { hardnessFromIons } from '../../../../stores/waters/water-hardness-rules';
import {
  presetFields,
  WATER_PRESETS,
  WaterPreset,
} from '../../../../stores/waters/water-presets';
import { waterSymbol } from '../../../../stores/waters/water-rules';
import { focusSetting, whenShown } from '../../../settings/group/focus-setting';
import { openChoice } from '../../../settings/group/open-choice';
import { WaterWording } from '../water-wording';

/** The value a row of the water detail opens the form at. */
export type WaterFormFocus = WaterField;

/** A value of the form with its name and unit, and the ids that tie them. */
interface AmountRow {
  readonly field: WaterField;
  readonly id: string;
  readonly labelId: string;
  readonly unitId: string;
  readonly unitTextId: string;
  /** The field is named by its label and its unit. */
  readonly labelledBy: string;
  readonly label: string;
  /** The unit as shown; dissolved solids have no choice. */
  readonly unit: string;
  readonly unitSaid: string;
  readonly unitField: UnitField | undefined;
}

/** A profile to start a new water from. */
interface PresetRow {
  readonly type: WATER_TYPES;
  readonly name: string;
  readonly line: string;
  /** Name and values in words, without "·" (Plan 2.19). */
  readonly said: string;
  readonly icon: string;
  readonly image: string | undefined;
}

/**
 * New water, copy of a water and edit water in one form (V4 K3), in a modal
 * on a phone and beside the list on a wide tablet: in a modal it closes the
 * modal, elsewhere it says `closed`. A new water starts with the choice of a
 * profile, whose values it fills in. Closing with changes asks first
 * (DiscardGuard). Nothing is written before "Save", which writes once and
 * rewrites only the values that were changed.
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
    IonTextarea,
    IonTitle,
    IonToolbar,
  ],
  // The fields look like those of the grinder form.
  styleUrls: [
    '../../../mill/mill-form/mill-form.component.scss',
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

  /** The form as a full screen modal, which guards its own closing. */
  public static async open(
    modalController: ModalController,
    props: {
      water?: DeepReadonly<IWater>;
      copyOf?: DeepReadonly<IWater>;
      focus?: WaterFormFocus;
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
  /** The value that takes focus once the form is shown. */
  public readonly focus = input<WaterFormFocus | undefined>(undefined);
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
  private readonly initialDraft = computed(() => waterDraft(this.base()));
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

  protected readonly presetRows = computed((): PresetRow[] =>
    WATER_PRESETS.map((preset) => {
      const fields = Object.assign(new Water(), presetFields(preset));
      const symbol = waterSymbol(preset.type);
      const tds = { value: preset.tds, unit: 'TDS' };
      const name = this.words.t(`WATER_TYPE_${preset.type}`);
      return {
        type: preset.type,
        name,
        line: [
          ...waterSubline(fields, 0, this.words.shown()),
          `TDS\u00a0${this.words.amount(tds)}`,
        ].join(' · '),
        said: [
          name,
          ...waterSubline(fields, 0, this.words.said()),
          `${this.words.t(WATER_FIELD_LABELS.tds)} ${this.words.amountSaid(tds)}`,
        ].join(', '),
        icon: symbol?.kind === 'icon' ? symbol.name : 'water-outline',
        image: symbol?.kind === 'image' ? symbol.src : undefined,
      };
    }),
  );
  protected readonly customSaid = computed(
    () =>
      `${this.words.t('WATER_TYPE_ADD_CUSTOM')}, ${this.words.t('WATER_FORM_CUSTOM_HINT')}`,
  );
  protected readonly twwRows = computed(() =>
    this.presetRows().slice(0, this.twwCount),
  );
  protected readonly moreRows = computed(() =>
    this.presetRows().slice(this.twwCount),
  );
  private readonly twwCount = WATER_PRESETS.filter(
    (preset) => preset.group === 'tww',
  ).length;

  private amountRow(field: WaterField): AmountRow {
    const unitField = field === 'tds' ? undefined : field;
    const key = unitField ? this.draft()[`${unitField}_type`] : 'TDS';
    const id = `water-form-${field}`;
    const label = this.words.t(WATER_FIELD_LABELS[field]);
    const unit =
      WATER_UNIT_KEYS.includes(key) || key === 'TDS'
        ? this.words.unit(key)
        : this.words.t('WATER_SECTION.WATER.WATER_UNIT.UNKNOWN');
    return {
      field,
      id,
      labelId: `${id}-label`,
      unitId: `${id}-unit`,
      unitTextId: `${id}-unit-text`,
      labelledBy: `${id}-label ${id}-unit-text`,
      label,
      unit,
      unitSaid: `${this.words.t('A11Y.UNIT_OF', { field: label })}, ${unit}`,
      unitField,
    };
  }

  /** The general hardness from calcium and magnesium, as the button names it. */
  protected readonly calculated = computed(() => {
    const value = hardnessFromIons(this.draft());
    if (value === undefined) {
      return undefined;
    }
    const unit = this.draft().general_hardness_type;
    const amount = { value, unit };
    return {
      value,
      shown: this.words.t('WATER_FORM_HARDNESS_CALC', {
        value: this.words.amount(amount),
      }),
      said: this.words.t('WATER_FORM_HARDNESS_CALC_SAY', {
        value: this.words.amountSaid(amount),
      }),
    };
  });

  /** Hardness and dissolved solids, then the minerals (V4 K3). */
  protected readonly sections = computed(() => [
    {
      title: 'WATER_FORM_HARDNESS',
      rows: WATER_HARDNESS.map((field) => this.amountRow(field)),
    },
    {
      title: 'WATER_MINERALS',
      rows: WATER_MINERALS.map((field) => this.amountRow(field)),
    },
  ]);

  public constructor() {
    addIcons({
      chevronDownOutline,
      chevronForwardOutline,
      closeOutline,
      waterOutline,
    });
    // In a modal, Ionic moves the focus to the modal once it is presented
    // (ionViewDidEnter); beside the list nothing does.
    afterNextRender(() => {
      if (!this.hostModal) {
        void this.focusField();
      }
    });
  }

  public ionViewDidEnter(): void {
    void this.focusField();
  }

  public ngOnInit(): void {
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      this.water() ? WATER_TRACKING.ACTIONS.EDIT : WATER_TRACKING.ACTIONS.ADD,
    );
  }

  /**
   * Puts focus on the value `focus` names; beside the list without one on
   * the title, so the form that took the place of the detail is read.
   */
  private async focusField(): Promise<void> {
    const focus = this.focus();
    if (focus) {
      await focusSetting(this.host.nativeElement, `water-form-${focus}`);
    } else if (!this.hostModal) {
      await this.focusTitle();
    }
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

  /** A profile, or custom water (null): the form with its values. */
  protected pick(type: WATER_TYPES | null): void {
    this.preset.set(
      WATER_PRESETS.find((preset) => preset.type === type) ?? null,
    );
    afterNextRender(() => void this.focusTitle(), {
      injector: this.injector,
    });
  }

  protected async chooseUnit(row: AmountRow): Promise<void> {
    const unitField = row.unitField;
    if (!unitField) {
      return;
    }
    const key = `${unitField}_type` as const;
    const chosen = await this.chooseUnitOf(
      this.words.t('A11Y.UNIT_OF', { field: row.label }),
      ['UNKNOWN', ...WATER_UNIT_KEYS].map((unit) => ({
        value: unit,
        label: this.words.t(`WATER_SECTION.WATER.WATER_UNIT.${unit}`),
      })),
      this.draft()[key],
    );
    if (chosen !== undefined) {
      this.draft.update((draft) => ({ ...draft, [key]: chosen }));
    }
    this.host.nativeElement
      .querySelector<HTMLElement>(`#${row.unitId}`)
      ?.focus();
  }

  /**
   * Writes the calculated general hardness into its field, the only one it
   * changes, and offers to take it back.
   */
  protected async takeCalculated(): Promise<void> {
    const calc = this.calculated();
    if (!calc) {
      return;
    }
    const before = this.draft().general_hardness;
    const written = String(calc.value);
    this.draft.update((draft) => ({ ...draft, general_hardness: written }));
    // The button is gone; the field it wrote keeps the focus.
    afterNextRender(
      () =>
        void focusSetting(
          this.host.nativeElement,
          'water-form-general_hardness',
        ),
      { injector: this.injector },
    );
    const undone = await this.uiToast.showUndoToast(
      'WATER_FORM_HARDNESS_TAKEN',
      {
        value: this.words.amount({
          value: calc.value,
          unit: this.draft().general_hardness_type,
        }),
      },
      { until: this.destroyRef },
    );
    if (undone && this.draft().general_hardness === written) {
      this.draft.update((draft) => ({ ...draft, general_hardness: before }));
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
    const fields = savedWater(this.draft(), stored);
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
