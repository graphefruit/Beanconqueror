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
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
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
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import { auditTime, map, of, startWith, switchMap } from 'rxjs';

import { storedOrReported } from '../../../classes/storedOrReported';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  isBlank,
  RequiredFields,
} from '../../../services/a11y/required-fields.service';
import { injectDiscardGuard } from '../../../services/discardGuard/discard-guard';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { DeviceState } from '../../../stores/devices/device-state';
import { VesselCommands } from '../../../stores/vessels/vessel-commands';
import {
  parseVesselWeight,
  vesselNamed,
  vesselText,
} from '../../../stores/vessels/vessel-rules';
import { VesselStore } from '../../../stores/vessels/vessel.store';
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

function draftOf(vessel: DeepReadonly<IVessel> | undefined): VesselDraft {
  return {
    name: vessel?.name ?? '',
    weight: vessel && vessel.weight > 0 ? String(vessel.weight) : '',
  };
}

/**
 * New vessel and edit vessel in one form (V5 T13), in the profile and from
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
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonInput,
    IonToolbar,
  ],
  styleUrl: '../../equipment/equipment-form.scss',
  styles: `
    .bq-card {
      display: flex;
      flex-direction: column;
      gap: var(--bq-space-3);
      margin-top: var(--bq-space-1);
    }

    .weigh {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--bq-space-1);
    }

    .weigh p {
      margin: 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    /* 6 below the name field; "Choose" beside the text while both fit, below
       it at the start otherwise (V5 T13). */
    .duplicate:not(:empty) {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--bq-space-1) var(--bq-space-3);
      margin-top: calc(var(--bq-space-1) / 2);
    }

    /* Out of the gaps of the field while empty, still a live region. */
    .duplicate:empty {
      position: absolute;
    }

    .duplicate ion-button {
      --padding-start: 0;
      --padding-end: 0;
      min-height: var(--bq-touch-target);
    }

    .duplicate p {
      margin: 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
      overflow-wrap: anywhere;
    }

    .applies {
      margin: var(--bq-space-2) var(--bq-gutter) 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }
  `,
  template: `
    <ion-header>
      <ion-toolbar class="bq-head">
        <ion-buttons slot="start">
          <ion-button [attr.aria-label]="'CLOSE' | translate" (click)="close()">
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <!-- Not ion-title: the title grows with the text and may wrap (V5 3.2). -->
        <div class="bq-form-title">
          <span
            id="vessel-form-title"
            role="heading"
            tabindex="-1"
            [attr.aria-level]="headingLevel"
            >{{ title() | translate }}</span
          >
        </div>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="bq-card">
        <div class="bq-field-group">
          <span class="bq-field-label" id="vessel-form-name-label">{{
            'NAME' | translate
          }}</span>
          <ion-input
            class="bq-field"
            id="vessel-form-name"
            aria-labelledby="vessel-form-name-label"
            [formField]="vesselForm.name"
            [errorText]="'NAME_REQUIRED' | translate"
            spellcheck="false"
            autocapitalize="sentences"
            required
          />
          <!-- Said when it appears; the field stays as typed. -->
          <div class="duplicate" aria-live="polite">
            @if (duplicate(); as twin) {
              <p>{{ twin.text }}</p>
              <ion-button
                fill="clear"
                class="bq-text"
                [attr.aria-label]="twin.pick"
                (click)="pick(twin.uuid)"
                >{{ 'VESSEL.PICK' | translate }}</ion-button
              >
            }
          </div>
        </div>
        <div class="bq-field-group">
          <span class="bq-field-label" id="vessel-form-weight-label">{{
            'VESSEL.EMPTY_WEIGHT_GRAMS' | translate
          }}</span>
          <ion-input
            class="bq-field"
            id="vessel-form-weight"
            aria-labelledby="vessel-form-weight-label"
            [formField]="vesselForm.weight"
            [errorText]="'VESSEL.WEIGHT_INVALID' | translate"
            inputmode="decimal"
            type="text"
          />
        </div>
        @if (scaleShown()) {
          <div class="weigh">
            <p>{{ scaleText() }}</p>
            <ion-button
              fill="outline"
              color="accent"
              aria-describedby="vessel-form-weigh-why"
              [disabled]="!weighable()"
              (click)="weigh()"
              >{{ 'VESSEL.WEIGH_EMPTY' | translate }}</ion-button
            >
            @if (!weighable()) {
              <p id="vessel-form-weigh-why">
                {{ 'VESSEL.WEIGH_ZERO' | translate }}
              </p>
            }
          </div>
        }
      </div>
      @if (applies(); as text) {
        <p class="applies">{{ text }}</p>
      }
    </ion-content>
    <ion-footer class="ion-no-border">
      <div class="bq-btnline">
        <ion-button class="bq-primary" color="accent" (click)="save()">{{
          'SAVE' | translate
        }}</ion-button>
      </div>
    </ion-footer>
  `,
})
export class VesselFormComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  // Not `modal`: Ionic reserves that name on the component of a modal.
  private readonly hostModal = inject(IonModalToken, { optional: true });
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
    const modal = await modalController.create({
      component: VesselFormComponent,
      id: VesselFormComponent.COMPONENT_ID,
      componentProps: props,
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<string>();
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
    this.words.t('VESSEL.SCALE_NOW', {
      value: this.words.grams(this.scaleWeight()),
    }),
  );

  /** Beside the list, below the title of the page. */
  protected readonly headingLevel = this.hostModal ? 1 : 2;
  protected readonly title = computed(() =>
    this.vessel() ? 'VESSEL.FORM_EDIT' : 'VESSEL.FORM_NEW',
  );

  private readonly initialDraft = computed(() => draftOf(this.vessel()));
  protected readonly draft = linkedSignal(() => this.initialDraft());
  /** The weight to save; undefined while it is no clear number of grams. */
  private readonly weight = computed(() => {
    const typed = this.draft().weight;
    const stored = this.vessel();
    // A weight taken over from old brews may have more decimals than can be
    // typed; it stays as it is while its field is not changed.
    return stored && typed === this.initialDraft().weight
      ? stored.weight
      : parseVesselWeight(typed);
  });
  protected readonly vesselForm = form(this.draft, (path) => {
    // Only spaces are no name either.
    validate(path.name, ({ value }) =>
      isBlank(value()) ? requiredError() : undefined,
    );
    validate(path.weight, () =>
      this.weight() === undefined ? { kind: 'weight' } : undefined,
    );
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
          pick: this.words.t('VESSEL.PICK_A11Y', {
            name: this.words.label(twin).name,
          }),
        }
      : undefined;
  });

  /** "Applies to all 312 brews with this vessel", when editing one with brews. */
  protected readonly applies = computed(() => {
    const vessel = this.vessel();
    const brews = vessel
      ? (this.usage.byVessel().get(vessel.config.uuid)?.brews ?? 0)
      : 0;
    return brews > 0
      ? this.words.t(
          pluralKey('VESSEL.APPLIES', brews, this.words.language()),
          {
            count: this.words.number(brews),
          },
        )
      : '';
  });

  private readonly guard = injectDiscardGuard({
    question: 'VESSEL.FORM_DISCARD_CONFIRM',
    changed: () =>
      JSON.stringify(this.draft()) !== JSON.stringify(this.initialDraft()),
    close: () => this.leave(false),
  });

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
      const title =
        this.host.nativeElement.querySelector<HTMLElement>(
          '#vessel-form-title',
        );
      if (!this.hostModal && title) {
        void whenShown(title).then(() => title.focus());
      }
    });
  }

  /** "×", Android back and Escape: asks first when something changed. */
  public close(): Promise<void> {
    return this.guard.confirmDismiss();
  }

  /** Beside the list: whether another vessel may replace the form. */
  public confirmLeave(): Promise<boolean> {
    return this.guard.confirmLeave();
  }

  /** Takes the weight on the scale as the empty weight. */
  protected weigh(): void {
    const weight = this.scaleWeight();
    if (weight <= 0) {
      return;
    }
    this.draft.update((draft) => ({ ...draft, weight: String(weight) }));
    this.announcer.announce(
      this.words.t('VESSEL.WEIGHED', { value: this.words.gramsSaid(weight) }),
    );
  }

  protected async save(): Promise<void> {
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
    await this.leave(true, uuid);
  }

  /** "Choose": the vessel already in the list instead of this one. */
  protected async pick(uuid: string): Promise<void> {
    this.picked.emit(uuid);
    await this.hostModal?.dismiss(uuid, 'picked');
  }

  /** The weight is no clear number: its error shows, the field takes the focus. */
  private reportWeight(): void {
    this.vesselForm.weight().markAsTouched();
    const field = this.host.nativeElement.querySelector<
      HTMLElement & { setFocus?: () => Promise<void> }
    >('#vessel-form-weight');
    // Ionic makes its error text a second live region; the announcement is
    // the one that is spoken.
    field?.querySelector('.error-text')?.removeAttribute('role');
    void field?.setFocus?.();
    this.announcer.announce(this.words.t('VESSEL.WEIGHT_INVALID'));
  }

  private async leave(saved: boolean, uuid?: string): Promise<void> {
    this.closed.emit(saved);
    await this.hostModal?.dismiss(uuid, saved ? 'saved' : 'closed');
  }
}

/** A scale reading to a tenth of a gram; none or no number is 0. */
function roundedGrams(weight: number | undefined): number {
  const grams = Math.round(Number(weight) * 10) / 10;
  return Number.isFinite(grams) ? grams : 0;
}
