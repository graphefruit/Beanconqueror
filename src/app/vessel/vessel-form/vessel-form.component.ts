import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  form,
  FormField,
  provideSignalFormsConfig,
  required,
  requiredError,
  validate,
} from '@angular/forms/signals';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import { auditTime, map, of, startWith, switchMap } from 'rxjs';

import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderComponent } from '../../../components/header/header.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { CellComponent } from '../../../components/ui/cell/cell.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { HeadTypingDirective } from '../../../components/ui/detail/head-typing.directive';
import { HeadSaveComponent } from '../../../components/ui/head-save/head-save.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  isBlank,
  RequiredFields,
} from '../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { numberText } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { DeviceState } from '../../../stores/devices/device-state';
import { VesselCommands } from '../../../stores/vessels/vessel-commands';
import {
  parseVesselWeight,
  vesselGrams,
  vesselNamed,
  vesselText,
} from '../../../stores/vessels/vessel-rules';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import {
  injectEquipmentForm,
  openFormModal,
} from '../../equipment/equipment-form';
import { whenShown } from '../../settings/group/focus-setting';
import { VesselWording } from '../vessel-wording';

/** What the form edits: the name and the empty weight as typed. */
interface VesselDraft {
  name: string;
  weight: string;
}

/** How the form closed with a vessel: saved, or one in the list chosen instead. */
export interface VesselFormDone {
  readonly uuid: string;
  /** "Choose" of "Already in the list": nothing was saved. */
  readonly picked: boolean;
}

/** Id of the title of the form, which names its column beside the list. */
export const VESSEL_FORM_TITLE = 'vessel-form-title';

/** A weight as it is typed in `language`: "238,5". */
function weightTyped(grams: number, language: string): string {
  return numberText(grams, language, { max: 10, grouping: false });
}

function draftOf(
  vessel: DeepReadonly<IVessel> | undefined,
  language: string,
): VesselDraft {
  const grams = vesselGrams(vessel);
  return {
    name: vessel?.name ?? '',
    weight: grams > 0 ? weightTyped(grams, language) : '',
  };
}

/**
 * New vessel and edit vessel in one form, in the profile and from
 * the vessel chooser of the brew form: its name and its empty weight, which
 * a connected scale can weigh. In a modal on a phone and beside the list on
 * a wide tablet: in a modal it closes the modal, elsewhere it says `closed`.
 * A change applies to every brew with the vessel at once, which the form
 * says; the beverage quantities stay. Closing with changes asks first
 * (DiscardGuard). A name already in the list is named with "Choose", which
 * takes that vessel instead (`picked`); adding a second one stays possible.
 * A weight that is no clear number of grams is refused at its field.
 */
@Component({
  selector: 'app-vessel-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-large]': 'large()' },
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
    CellComponent,
    DetailHeadComponent,
    FormField,
    HeaderComponent,
    HeadSaveComponent,
    HeadTypingDirective,
    ThumbComponent,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
  ],
  styles: `
    /* Quiet below the boxes of the card: what the scale shows. */
    .scale {
      margin: calc(-2 * var(--bq-space-1)) 0 0;
      font-size: var(--bq-type-caption);
      line-height: 1.35;
      color: var(--bq-text-secondary);
    }

    /* "Choose" beside the text while both fit, below it at the start otherwise. */
    .duplicate:not(:empty) {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--bq-space-2) var(--bq-space-3);
    }

    /* Out of the gaps of the fields while empty, still a live region. */
    .duplicate:empty {
      position: absolute;
    }

    .duplicate p {
      flex: 1 1 10em;
      margin: 0;
      font-size: var(--bq-type-group);
      line-height: 1.4;
      overflow-wrap: anywhere;
    }

    .applies {
      margin: 0;
      padding-inline: calc(var(--bq-space-1) / 2);
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .bq-form-section + .applies {
      margin-block-start: calc(-1 * var(--bq-space-1));
    }
  `,
  template: `
    <ion-header>
      <app-header
        [title]="title() | translate"
        [titleId]="titleId"
        [inPane]="inPane"
        [class.bq-head-goes-on]="head()?.rolled() === false"
        [rolled]="head()?.rolled()"
        [runningName]="name() || (title() | translate)"
        (runningPressed)="toTop()"
      >
        <ion-button
          header-slot="start"
          [attr.aria-label]="'CLOSE' | translate"
          (click)="close()"
        >
          <ion-icon slot="icon-only" name="close-outline" aria-hidden="true" />
        </ion-button>
        <app-head-save
          header-slot="end"
          [busy]="saving()"
          [done]="saved()"
          (save)="save()"
        />
      </app-header>
    </ion-header>
    <ion-content appHeadTyping #words="headTyping">
      <!-- A new vessel has nothing to show yet. -->
      @if (stored(); as stored) {
        <app-detail-head
          ofForm
          [name]="name() || stored.title"
          [quiet]="!name()"
          [lines]="stored.lines"
          [typing]="words.typing()"
        >
          <app-thumb bqLead size="form" icon="beanconqueror-nodo-water-jug" />
        </app-detail-head>
      }
      <div class="bq-form-sheet">
        <section
          class="bq-form-section"
          aria-labelledby="vessel-form-section-title"
        >
          <h2
            class="bq-form-section-head"
            id="vessel-form-section-title"
            [attr.aria-level]="sectionLevel"
          >
            <ion-icon
              name="beanconqueror-nodo-water-jug"
              aria-hidden="true"
            />{{ 'BREW_DATA_VESSEL' | translate }}
          </h2>
          <app-cell
            id="vessel-form-name"
            label="NAME"
            kind="text"
            [terms]="true"
            [error]="nameMissing() ? 'NAME_REQUIRED' : ''"
            [formField]="vesselForm.name"
          />
          <!-- Named with its unit, also while there is no value beside it. -->
          @let filled = draft().weight !== '';
          @let grams = 'SETTINGS_STEPPER.UNIT_GRAMS' | translate;
          <app-cell
            id="vessel-form-weight"
            label="VESSEL.EMPTY_WEIGHT"
            [wide]="true"
            unit="g"
            [labelSaid]="filled ? '' : grams"
            [unitSaid]="filled ? grams : ''"
            [scaleLabel]="scaleShown() ? 'VESSEL.WEIGH_EMPTY' : ''"
            [scaleDisabled]="!weighable()"
            [describedFrom]="scaleShown() ? 'vessel-form-scale' : ''"
            [error]="weightWrong() ? 'VESSEL.WEIGHT_INVALID' : ''"
            [formField]="vesselForm.weight"
            (scalePressed)="weigh()"
          />
          @if (scaleShown()) {
            <p class="scale" id="vessel-form-scale">{{ scaleText() }}</p>
          }
          <!-- Said when it appears; the field stays as typed. -->
          <div class="duplicate" aria-live="polite">
            @if (duplicate(); as twin) {
              <p>{{ twin.text }}</p>
              <button
                type="button"
                class="bq-outline-pill bq-outline-pill-key"
                [attr.aria-label]="
                  'VESSEL.PICK_SCREEN_READER'
                    | translate: { vesselName: twin.name }
                "
                (click)="pick(twin.uuid)"
              >
                {{ 'VESSEL.PICK' | translate }}
              </button>
            }
          </div>
        </section>
        @if (applies(); as text) {
          <p class="applies">{{ text }}</p>
        }
      </div>
    </ion-content>
  `,
})
export class VesselFormComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly words = inject(VesselWording);
  private readonly usage = inject(BrewUsageStore);
  private readonly requiredFields = inject(RequiredFields);
  private readonly commands = inject(VesselCommands);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly announcer = inject(Announcer);
  private readonly deviceState = inject(DeviceState);
  private readonly vessels = inject(VesselStore).entries;

  public static readonly COMPONENT_ID = 'vessel-form';

  /**
   * The form as a full screen modal, which guards its own closing. Resolves
   * the vessel saved or chosen instead, undefined when the form was closed.
   */
  public static async open(
    modalController: ModalController,
    props: { vessel?: DeepReadonly<IVessel> },
  ): Promise<VesselFormDone | undefined> {
    const { data, role } = await openFormModal<string>(
      modalController,
      VesselFormComponent,
      props,
    );
    return (role === 'saved' || role === 'picked') && data !== undefined
      ? { uuid: data, picked: role === 'picked' }
      : undefined;
  }

  /** The vessel to edit; none for a new one. */
  public readonly vessel = input<DeepReadonly<IVessel> | undefined>(undefined);
  /** The form is done, `true` when it saved. */
  public readonly closed = output<boolean>();
  /** "Choose" beside the list: the uuid of the vessel already in it. */
  public readonly picked = output<string>();

  /** "Weigh empty vessel" with a connected scale and its live weight. */
  protected readonly scaleShown = this.deviceState.scaleConnected;
  private readonly scaleWeight = signal(0);
  protected readonly weighable = computed(() => this.scaleWeight() > 0);
  protected readonly scaleText = computed(() =>
    this.scaleWeight() === 0
      ? this.words.t('VESSEL.WEIGH_ZERO')
      : this.words.t('VESSEL.SCALE_NOW', {
          value: this.words.grams(this.scaleWeight()),
        }),
  );

  protected readonly title = computed(() =>
    this.vessel() ? 'VESSEL.FORM_EDIT' : 'VESSEL.ADD',
  );
  protected readonly titleId = VESSEL_FORM_TITLE;
  protected readonly large = largeTextOfApp();
  protected readonly head = viewChild(DetailHeadComponent);
  private readonly content = viewChild.required(IonContent);

  private readonly initialDraft = computed(() =>
    draftOf(this.vessel(), this.words.language()),
  );
  protected readonly draft = linkedSignal(() => this.initialDraft());
  protected readonly name = computed(() => this.draft().name.trim());
  /** The weight to save; undefined while it is no clear number of grams. */
  private readonly weight = computed(() => {
    const typed = this.draft().weight;
    const stored = this.vessel();
    // A weight taken over from old brews may have more decimals than can be
    // typed; it stays as it is while its field is not changed.
    return stored && typed === this.initialDraft().weight
      ? vesselGrams(stored)
      : parseVesselWeight(typed);
  });
  protected readonly vesselForm = form(this.draft, (path) => {
    required(path.name);
    // Only spaces are no name either.
    validate(path.name, ({ value }) =>
      isBlank(value()) ? requiredError() : undefined,
    );
    validate(path.weight, () =>
      this.weight() === undefined ? { kind: 'weight' } : undefined,
    );
  });

  protected readonly nameMissing = computed(() => {
    const name = this.vesselForm.name();
    return name.touched() && name.invalid();
  });
  protected readonly weightWrong = computed(() => {
    const weight = this.vesselForm.weight();
    return weight.touched() && weight.invalid();
  });

  /** "Already in the list: Carafe · 238 g", for the name typed. */
  protected readonly duplicate = computed(() => {
    const twin = vesselNamed(
      this.vessels(),
      this.draft().name,
      this.vessel()?.config.uuid,
    );
    return twin
      ? {
          uuid: twin.config.uuid,
          text: this.words.t('VESSEL.DUPLICATE', {
            vessel: vesselText(twin, (value) => this.words.grams(value)),
          }),
          name: this.words.label(twin).name,
        }
      : undefined;
  });

  private readonly brews = computed(() => {
    const uuid = this.vessel()?.config.uuid;
    return uuid ? (this.usage.byVessel().get(uuid)?.brews ?? 0) : 0;
  });
  /** The name it has and its brews, for the head of the form that edits it. */
  protected readonly stored = computed(() => {
    const vessel = this.vessel();
    return vessel
      ? {
          title: this.words.title(vessel),
          lines: [[this.words.brews(this.brews())]],
        }
      : undefined;
  });

  /** "Applies to all 312 brews with this vessel", when editing one with brews. */
  protected readonly applies = computed(() => {
    const brews = this.brews();
    return brews > 0
      ? this.words.t(
          pluralKey('VESSEL.APPLIES', brews, this.words.language()),
          {
            count: this.words.number(brews),
          },
        )
      : '';
  });

  private readonly equipment = injectEquipmentForm({
    initial: () => this.initialDraft(),
    current: () => this.draft(),
    closed: this.closed,
  });
  /** Beside the list: its title and headings are a level lower. */
  protected readonly inPane = !this.equipment.hostModal;
  protected readonly sectionLevel = this.inPane ? 3 : null;
  protected readonly saving = this.equipment.saving;
  protected readonly saved = this.equipment.saved;

  public constructor() {
    addIcons({ closeOutline });
    // A scale that goes away weighs nothing, so no old reading is taken.
    // The live weight is shown five times a second at most.
    toObservable(this.deviceState.scale)
      .pipe(
        switchMap((scale) =>
          scale
            ? scale.weightChange.pipe(
                map((weight) => weight.actual),
                auditTime(200),
                startWith(scale.getWeight()),
              )
            : of(0),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((weight) => this.scaleWeight.set(roundedGrams(weight)));
    // In a modal, Ionic moves the focus to the modal once it is presented;
    // beside the list nothing does, so the form is read from its title.
    afterNextRender(() => {
      const title = this.host.nativeElement.querySelector<HTMLElement>(
        `#${VESSEL_FORM_TITLE}`,
      );
      if (!this.equipment.hostModal && title) {
        void whenShown(title).then(() => title.focus());
      }
    });
  }

  /** "×", Android back and Escape: asks first when something changed. */
  public close(): Promise<void> {
    return this.equipment.guard.confirmDismiss();
  }

  /** Beside the list: whether another vessel may replace the form. */
  public confirmLeave(): Promise<boolean> {
    return this.equipment.guard.confirmLeave();
  }

  protected toTop(): void {
    void this.content().scrollToTop(300);
  }

  /** Takes the weight on the scale as the empty weight. */
  protected weigh(): void {
    const weight = this.scaleWeight();
    if (weight <= 0) {
      return;
    }
    this.draft.update((draft) => ({
      ...draft,
      weight: weightTyped(weight, this.words.language()),
    }));
    this.announcer.announce(
      this.words.t('VESSEL.WEIGHED', { value: this.words.gramsSaid(weight) }),
    );
  }

  protected save(): Promise<void> {
    return this.equipment.run(() => this.store());
  }

  private async store(): Promise<void> {
    if (this.vesselForm.name().invalid()) {
      this.vesselForm.name().markAsTouched();
      await this.requiredFields.report(this.host.nativeElement);
      return;
    }
    const weight = this.weight();
    if (weight === undefined) {
      this.reportWeight();
      return;
    }
    const fields = { name: this.draft().name.trim(), weight };
    const stored = this.vessel();
    let uuid: string | undefined;
    const saved = await storedOrReported(this.uiAlert, async () => {
      uuid = stored
        ? (await this.commands.edit(stored.config.uuid, fields))
          ? stored.config.uuid
          : undefined
        : await this.commands.add(fields);
      return uuid !== undefined;
    });
    if (!saved) {
      return;
    }
    void this.uiToast.showInfoToast(
      stored ? 'VESSEL.TOAST_EDITED' : 'VESSEL.TOAST_ADDED',
    );
    await this.equipment.leave(true, uuid);
  }

  /** "Choose": the vessel already in the list instead of this one. */
  protected async pick(uuid: string): Promise<void> {
    this.picked.emit(uuid);
    await this.equipment.hostModal?.dismiss(uuid, 'picked');
  }

  /** The weight is no clear number: its error shows, the field takes the focus. */
  private reportWeight(): void {
    this.vesselForm.weight().markAsTouched();
    this.host.nativeElement
      .querySelector<HTMLElement>('#vessel-form-weight input')
      ?.focus();
    this.announcer.announce(this.words.t('VESSEL.WEIGHT_INVALID'));
  }
}

/** A scale reading to a tenth of a gram; none or no number is 0. */
function roundedGrams(weight: number | undefined): number {
  const grams = Math.round(Number(weight) * 10) / 10;
  return Number.isFinite(grams) ? grams : 0;
}
