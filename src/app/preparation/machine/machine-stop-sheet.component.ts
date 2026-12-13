import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonModalToken,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline, warningOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { LagCardComponent } from '../../../components/ui/lag-card/lag-card.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { lagDiffers } from '../../../stores/preparations/lag-rules';
import {
  secondsText,
  StopEntry,
  StopValues,
} from '../../../stores/preparations/machine-rules';
import {
  StopOff,
  stopOffKind,
  volumeTooSmall,
} from '../../../stores/preparations/stop-weight-rules';
import { announceStep } from '../../settings/group/open-choice';
import { closeMachineSheet } from './machine-sheet';
import { LagTexts } from './machine-texts';

/** What the sheet closes with; `reset`: the learned lag was set back. */
export type StopAnswer = StopValues & { readonly reset?: boolean };

const OFF_KEYS: Record<StopOff, string> = {
  hand: 'PREPARATION_MACHINE_STOP_OFF_HAND',
  program: 'PREPARATION_MACHINE_STOP_OFF_PROGRAM',
  volume: 'PREPARATION_MACHINE_STOP_OFF_VOLUME',
  script: 'PREPARATION_MACHINE_STOP_OFF_SCRIPT',
};

/** Where the stepper starts when "Stop at weight" is switched on: a double espresso. */
const START_GRAMS = 36;

/**
 * One program in one mode (V5 T7 point 2): "Stop at weight" with its weight,
 * what a Sanremo program is set to at the machine, and the lag; a learned
 * lag as its card with Reset, one the user sets with a stepper. Nothing is
 * stored here; the page stores the answer on Save.
 */
@Component({
  selector: 'app-machine-stop-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    LagCardComponent,
    StepperComponent,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonToggle,
    IonContent,
    IonFooter,
  ],
  styleUrls: ['./machine-sheet.scss', './machine-stop-sheet.component.scss'],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head m-sheet-head">
        <ion-buttons slot="start">
          <ion-button [attr.aria-label]="'CLOSE' | translate" (click)="close()">
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <div class="m-sheet-title">
          <span role="heading" aria-level="1">{{ title() }}</span>
          <span class="mode">{{ mode() }}</span>
        </div>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="m-card">
        <!-- The weight right under its switch, without a line (V5 T7). -->
        <div>
          <div class="m-row">
            <ion-toggle
              labelPlacement="start"
              justify="space-between"
              [checked]="on()"
              (ionChange)="on.set($event.detail.checked)"
            >
              <span class="m-texts">
                <span class="m-plain">{{
                  'PREPARATION_MACHINE_STOP_AT_WEIGHT' | translate
                }}</span>
                @if (!on()) {
                  <span class="m-value">{{
                    offKey() | translate: { program: title(), ml: volume() }
                  }}</span>
                }
              </span>
            </ion-toggle>
          </div>
          @if (on()) {
            <div class="stepper">
              <app-stepper
                class="outline"
                [label]="'PREPARATION_MACHINE_STOP_AT_WEIGHT' | translate"
                [value]="weight()"
                [min]="1"
                [max]="200"
                [step]="0.5"
                [fixedDecimals]="true"
                unit="g"
                [unitName]="'SETTINGS_STEPPER.UNIT_GRAMS' | translate"
                [language]="language()"
                (valueChange)="weight.set($event ?? weight())"
                (announce)="say($event)"
              />
              @if (startNote()) {
                <p class="note">{{ startNote() }}</p>
              }
            </div>
          }
        </div>
        @if (volume(); as ml) {
          <div class="m-row volume">
            <span class="m-texts">
              <span class="m-plain">{{
                'PREPARATION_MACHINE_STOP_VOLUME' | translate
              }}</span>
              <span class="m-value" aria-live="polite">
                @if (tooSmall()) {
                  <span class="warn">
                    <ion-icon name="warning-outline" aria-hidden="true" />
                    {{
                      'PREPARATION_MACHINE_STOP_VOLUME_SMALL'
                        | translate: { ml }
                    }}
                  </span>
                } @else {
                  {{ 'PREPARATION_MACHINE_STOP_VOLUME_HINT' | translate }}
                }
              </span>
            </span>
            <span class="ml">{{ ml }}&nbsp;ml</span>
          </div>
        }
        <!-- Xenia: counting the lag in matters only while it stops. -->
        @if (brewByWeight() !== undefined && on()) {
          <div class="m-row">
            <ion-toggle
              labelPlacement="start"
              justify="space-between"
              [checked]="brewByWeight()"
              (ionChange)="brewByWeight.set($event.detail.checked)"
            >
              <span class="m-texts">
                <span class="m-plain">{{
                  'PREPARATION_DEVICE.TYPE_XENIA.BREW_BY_WEIGHT_ACTIVE'
                    | translate
                }}</span>
                <!-- The seconds are in the lag below it. -->
                <span class="m-value">{{
                  'PREPARATION_MACHINE_STOP_COUNTS_LAG' | translate
                }}</span>
              </span>
            </ion-toggle>
          </div>
        }
      </div>
      <!-- A lag matters only while the weight stops (V5 T7). -->
      @if (on() && entry().lag.learned) {
        <app-lag-card
          class="m-gap"
          cardId="sheet"
          [title]="lagTexts().title"
          [origin]="lagTexts().origin"
          [misses]="entry().lag.misses"
          [alt]="lagTexts().alt"
          [hint]="lagTexts().hint"
          [resetLabel]="lagTexts().reset"
          (resetTapped)="answer(true)"
        />
      } @else if (setsLag()) {
        <div class="m-card m-gap">
          <div class="stepper bq-stepper-row" #lagRow tabindex="-1">
            <span class="bq-stepper-label">{{
              'PREPARATION_MACHINE_LAG' | translate
            }}</span>
            <app-stepper
              class="outline"
              [label]="'PREPARATION_MACHINE_LAG' | translate"
              [value]="lag()"
              [min]="entry().lag.min"
              [max]="2"
              [step]="0.05"
              [fixedDecimals]="true"
              unit="s"
              [unitName]="'SETTINGS_STEPPER.UNIT_SECONDS' | translate"
              [language]="language()"
              (valueChange)="lag.set($event ?? lag())"
              (announce)="say($event)"
            />
          </div>
          @if (lagChanged()) {
            <div class="m-row">
              <button type="button" class="m-text" (click)="resetLag()">
                {{
                  'PREPARATION_MACHINE_LAG_RESET'
                    | translate: { seconds: resetSeconds() }
                }}
              </button>
            </div>
          }
        </div>
      }
    </ion-content>
    <ion-footer class="m-foot">
      <button type="button" class="m-primary" (click)="answer(false)">
        {{ 'SAVE' | translate }}
      </button>
    </ion-footer>
  `,
})
export class MachineStopSheetComponent {
  /** "Program 1", or "Stop at weight" for a machine without programs. */
  public readonly title = input.required<string>();
  /** "Barista mode" or "New brew". */
  public readonly mode = input.required<string>();
  public readonly entry = input.required<StopEntry>();
  public readonly lagTexts = input.required<LagTexts>();
  /** What a Sanremo program is set to at the machine, in ml; none for others. */
  public readonly volume = input<number | undefined>(undefined);
  public readonly language = input('en');
  /** The machine; a Xenia runs its script without the stop. */
  public readonly type = input<PreparationDeviceType | undefined>(undefined);
  /** New brews: when the weight applies under the chosen start value. */
  public readonly startNote = input('');

  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly lagRow = viewChild<ElementRef<HTMLElement>>('lagRow');
  protected readonly say = announceStep();

  protected readonly on = linkedSignal(() => this.entry().weight > 0);
  protected readonly weight = linkedSignal(() =>
    this.entry().weight > 0 ? this.entry().weight : START_GRAMS,
  );
  protected readonly lag = linkedSignal(() => this.entry().lag.seconds);
  protected readonly brewByWeight = linkedSignal(
    () => this.entry().brewByWeight,
  );

  /** What happens to the shot without the stop (V5 T7 point 12). */
  protected readonly offKey = computed(
    () =>
      OFF_KEYS[stopOffKind(this.type(), this.entry().program, this.volume())],
  );
  /** A lag acts only while the weight stops, a Xenia's while counted in. */
  protected readonly setsLag = computed(
    () => this.on() && this.brewByWeight() !== false,
  );
  protected readonly tooSmall = computed(
    () => this.on() && volumeTooSmall(this.volume(), this.weight()),
  );
  protected readonly resetSeconds = computed(() =>
    secondsText(this.entry().lag.reset, this.language()),
  );
  protected readonly lagChanged = computed(() =>
    lagDiffers(this.lag(), this.entry().lag.reset),
  );

  public constructor() {
    addIcons({ closeOutline, warningOutline });
  }

  /** The button goes with the change; the focus stays with the lag. */
  protected resetLag(): void {
    this.lag.set(this.entry().lag.reset);
    this.lagRow()?.nativeElement.focus();
  }

  /** Answers what the sheet shows; a reset sets the learned lag back. */
  protected answer(reset: boolean): void {
    const answer: StopAnswer = {
      weight: this.on() ? this.weight() : 0,
      lag: reset ? this.entry().lag.reset : this.lag(),
      ...(this.brewByWeight() !== undefined && {
        brewByWeight: this.brewByWeight(),
      }),
      ...(reset && { reset }),
    };
    void closeMachineSheet(this.hostModal, answer);
  }

  protected close(): void {
    void closeMachineSheet(this.hostModal);
  }
}
