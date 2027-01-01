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

import { IonContent, IonFooter, IonIcon, IonModalToken } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { LagCardComponent } from '../../../components/ui/lag-card/lag-card.component';
import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { lagDiffers } from '../../../stores/preparations/lag-rules';
import {
  secondsText,
  StopEntry,
  StopValues,
} from '../../../stores/preparations/machine-rules';
import {
  stopOffKind,
  SWITCHED_ON_GRAMS,
  volumeTooSmall,
} from '../../../stores/preparations/stop-weight-rules';
import { announceStep } from '../../settings/group/open-choice';
import { closeMachineSheet } from './machine-sheet';
import { LagTexts, STOP_OFF_KEYS } from './machine-texts';

/** What the sheet closes with; `reset`: the learned lag was set back. */
export type StopAnswer = StopValues & { readonly reset?: boolean };

/**
 * One program in one mode: the weight it stops at, what a Sanremo program is set to at the
 * machine, and the lag; a learned lag with how the last shots hit their target and Reset, one
 * the user sets with a stepper. It knows neither the page nor the card that opens it. Nothing is
 * stored here; the page stores the answer on Save.
 */
@Component({
  selector: 'app-machine-stop-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
    LagCardComponent,
    SaveLineComponent,
    StepperComponent,
    IonIcon,
    IonContent,
    IonFooter,
  ],
  styleUrls: ['./machine-sheet.scss', './machine-stop-sheet.component.scss'],
  template: `
    <app-sheet-head [title]="title()" (closed)="close()" />
    <ion-content>
      <app-sheet-edge />
      <p class="mode">{{ mode() }}</p>
      @if (!entry().lag.learned) {
        <h2>{{ 'PREPARATION_MACHINE_STOP_START_FIXED' | translate }}</h2>
        @if (startNote()) {
          <p class="note">{{ startNote() }}</p>
        }
      }
      <div class="part" [class.tall]="entry().lag.learned">
        <div class="bq-stepper-row">
          <span class="bq-stepper-label">{{
            'PREPARATION_MACHINE_STOP_AT_WEIGHT' | translate
          }}</span>
          <app-stepper
            [label]="'PREPARATION_MACHINE_STOP_AT_WEIGHT' | translate"
            [value]="weight()"
            [off]="!on()"
            [min]="1"
            [max]="200"
            [step]="0.5"
            unit="g"
            [unitName]="'SETTINGS_STEPPER.UNIT_GRAMS' | translate"
            [language]="language()"
            (valueChange)="setWeight($event)"
            (announce)="say($event)"
          />
          <p class="bq-stepper-hint">
            {{ offKey() | translate: { program: program(), ml: volume() } }}
          </p>
        </div>
      </div>
      @if (volume(); as ml) {
        <div class="part volume">
          <span class="name">{{
            'PREPARATION_MACHINE_STOP_VOLUME' | translate
          }}</span>
          <span class="bq-figure">{{ ml }}<small>&#160;ml</small></span>
          <span class="bq-stepper-hint" aria-live="polite">
            @if (tooSmall()) {
              <span class="warn">
                <ion-icon name="warning-outline" aria-hidden="true" />
                {{
                  'PREPARATION_MACHINE_STOP_VOLUME_SMALL' | translate: { ml }
                }}
              </span>
            } @else {
              {{ 'PREPARATION_MACHINE_STOP_VOLUME_HINT' | translate }}
            }
          </span>
        </div>
      }
      <!-- A lag matters only while the weight stops. -->
      @if (on() && entry().lag.learned) {
        <app-lag-card
          plain
          class="part"
          cardId="sheet"
          [title]="lagTexts().title"
          [origin]="lagTexts().origin"
          [misses]="entry().lag.misses"
          [alt]="lagTexts().alt"
          [hint]="lagTexts().hint"
          [resetLabel]="lagTexts().reset"
          (resetTapped)="answer(true)"
        />
      } @else if (on()) {
        <div class="part">
          <div class="stepper bq-stepper-row" #lagRow tabindex="-1">
            <span class="bq-stepper-label">{{
              'PREPARATION_MACHINE_LAG' | translate
            }}</span>
            <app-stepper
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
            <p class="bq-stepper-hint">
              {{
                (entry().brewByWeight === false
                  ? 'MACHINE_STOP.LAG_NEEDS_BREW_BY_WEIGHT'
                  : 'MACHINE_STOP.FACTORY_LAG'
                ) | translate: { seconds: resetSeconds() }
              }}
            </p>
          </div>
          @if (lagChanged()) {
            <button
              type="button"
              class="reset bq-outline-pill bq-outline-pill-key"
              (click)="resetLag()"
            >
              {{
                'PREPARATION_MACHINE_LAG_RESET'
                  | translate: { seconds: resetSeconds() }
              }}
            </button>
          }
        </div>
      }
    </ion-content>
    <ion-footer class="ion-no-border">
      <app-save-line detail (save)="answer(false)" />
    </ion-footer>
  `,
})
export class MachineStopSheetComponent {
  /** "P1: Barista mode", "Stop and lag". */
  public readonly title = input.required<string>();
  /** The program in a sentence, "P1". */
  public readonly program = input('');
  /** What it is for: "Brew · Program 1". */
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
    this.entry().weight > 0 ? this.entry().weight : SWITCHED_ON_GRAMS,
  );
  protected readonly lag = linkedSignal(() => this.entry().lag.seconds);

  /** What happens to the shot without the stop. */
  protected readonly offKey = computed(
    () =>
      STOP_OFF_KEYS[
        stopOffKind(this.type(), this.entry().program, this.volume())
      ],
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
    addIcons({ warningOutline });
  }

  /** Off keeps the weight, which comes back as it is switched on again. */
  protected setWeight(grams: number | null): void {
    this.on.set(grams !== null);
    if (grams !== null) {
      this.weight.set(grams);
    }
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
      ...(reset && { reset }),
    };
    void closeMachineSheet(this.hostModal, answer);
  }

  protected close(): void {
    void closeMachineSheet(this.hostModal);
  }
}
