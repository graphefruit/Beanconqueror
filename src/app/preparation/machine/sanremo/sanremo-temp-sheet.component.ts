import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  SanremoApiError,
  sanremoErrorKey,
} from '../../../../classes/preparationDevice/sanremo/sanremo-api';
import { StepperComponent } from '../../../../components/ui/stepper/stepper.component';
import {
  changedSetpoints,
  SanremoSetpointKey,
  SanremoSetpoints,
  setpointOutcome,
} from '../../../../stores/sanremo/sanremo-machine-rules';
import { closeSrSheet } from '../../../sanremo/sr-sheet';
import { announceStep } from '../../../settings/group/open-choice';

/** One setpoint of the sheet with what is said beside its stepper. */
export interface SanremoTempRow {
  readonly key: SanremoSetpointKey;
  readonly label: string;
  /** "80–110 °C · ist 93,1 °C". */
  readonly line: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit: string;
  readonly unitName: string;
  /** The value with its unit, "94,0 °C". */
  readonly format: (value: number) => string;
}

/**
 * Sends one value, rejecting when the machine did not take it, and resolves
 * how reading it back went. It tells the page what the machine now holds, so
 * the page is right however the sheet is closed.
 */
export type SanremoSetpointWrite = (
  key: SanremoSetpointKey,
  value: number,
) => Promise<PromiseSettledResult<number>>;

const OUTCOME_KEYS = {
  accepted: 'SANREMO_MACHINE_OUTCOME_ACCEPTED',
  differs: 'SANREMO_MACHINE_OUTCOME_DIFFERS',
  unconfirmed: 'SANREMO_MACHINE_OUTCOME_UNCONFIRMED',
  unverified: 'SANREMO_MACHINE_OUTCOME_UNVERIFIED',
} as const;

interface Outcome {
  readonly ok: boolean;
  readonly text: string;
}

/**
 * "Temperaturen und Dampf" (concept K9, k9-sr-temp): coffee boiler, group
 * and steam pressure with their range and what the machine reports. Apply
 * sends what changed, one value after the other, and reads each back. When
 * every value was taken the sheet closes; otherwise it stays open and says
 * beside each value whether it was taken, refused, not reported back or not
 * read back.
 */
@Component({
  selector: 'app-sanremo-temp-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    StepperComponent,
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonItem,
    IonList,
    IonToolbar,
  ],
  styleUrls: [
    '../../../sanremo/sr-sheet.scss',
    './sanremo-temp-sheet.component.scss',
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="sr-sheet-head">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target)"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <h1 class="sr-sheet-title">
          {{ 'SANREMO_MACHINE_TEMPERATURES' | translate }}
        </h1>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="sr-body">
        <ion-list class="bq-rows" inset>
          @for (row of rows(); track row.key; let first = $first) {
            <ion-item>
              <div
                class="bq-stepper-row"
                role="group"
                [attr.aria-label]="row.label"
              >
                <span class="bq-stepper-label" aria-hidden="true">
                  <span class="sr-label">{{ row.label }}</span>
                  <span class="sr-value">{{ row.line }}</span>
                </span>
                <app-stepper
                  class="outline"
                  [attr.data-sr-focus]="first ? '' : null"
                  [label]="row.label"
                  [value]="picked()[row.key]"
                  [min]="row.min"
                  [max]="row.max"
                  [step]="row.step"
                  [unit]="row.unit"
                  [unitName]="row.unitName"
                  (valueChange)="pick(row.key, $event)"
                  (announce)="announce($event)"
                />
                @if (outcomes()[row.key]; as outcome) {
                  <span
                    class="outcome"
                    [class.refused]="!outcome.ok"
                    [attr.role]="outcome.ok ? 'status' : 'alert'"
                    >{{ outcome.text }}</span
                  >
                }
              </div>
            </ion-item>
          }
        </ion-list>
        <p class="sr-note">{{ 'SANREMO_MACHINE_TEMP_NOTE' | translate }}</p>
      </div>
    </ion-content>
    <ion-footer class="ion-no-border">
      <div class="sr-foot">
        <ion-button
          class="bq-primary main"
          color="accent"
          [attr.aria-disabled]="sending()"
          (click)="apply($event.target)"
        >
          {{ 'SANREMO_PROFILE_APPLY' | translate }}
        </ion-button>
      </div>
    </ion-footer>
  `,
})
export class SanremoTempSheetComponent {
  private readonly translate = inject(TranslateService);

  public readonly rows = input.required<readonly SanremoTempRow[]>();
  /** Only what the machine gave; the rows are the same keys. */
  public readonly values = input.required<Partial<SanremoSetpoints>>();
  public readonly write = input.required<SanremoSetpointWrite>();

  protected readonly announce = announceStep();
  protected readonly picked = linkedSignal(() => this.values());
  protected readonly outcomes = signal<
    Partial<Record<SanremoSetpointKey, Outcome>>
  >({});
  protected readonly sending = signal(false);
  /** What the machine holds now; the next Apply starts from it. */
  private held: Partial<SanremoSetpoints> | undefined;

  public constructor() {
    addIcons({ closeOutline });
  }

  protected pick(key: SanremoSetpointKey, value: number | null): void {
    if (value !== null) {
      this.picked.update((picked) => ({ ...picked, [key]: value }));
    }
  }

  protected close(from: EventTarget | null): void {
    void closeSrSheet(from);
  }

  protected async apply(from: EventTarget | null): Promise<void> {
    if (this.sending()) {
      return;
    }
    const picked = this.picked();
    let held = { ...(this.held ?? this.values()) };
    const keys = changedSetpoints(held, picked);
    this.sending.set(true);
    this.outcomes.set({});
    let allTaken = true;
    for (const key of keys) {
      const row = this.rows().find((each) => each.key === key);
      let outcome: Outcome;
      try {
        const readBack = await this.write()(key, picked[key]);
        const value =
          readBack.status === 'fulfilled' ? readBack.value : picked[key];
        const result = setpointOutcome(picked[key], readBack);
        held = { ...held, [key]: value };
        outcome = {
          ok: result === 'accepted' || result === 'unconfirmed',
          text: this.text(OUTCOME_KEYS[result], { value: row.format(value) }),
        };
        allTaken &&= result === 'accepted';
      } catch (error) {
        allTaken = false;
        outcome = {
          ok: false,
          text:
            error instanceof SanremoApiError && error.code === 'REJECTED'
              ? this.text('SANREMO_MACHINE_OUTCOME_REJECTED')
              : this.text(sanremoErrorKey(error)),
        };
      }
      this.outcomes.update((outcomes) => ({ ...outcomes, [key]: outcome }));
    }
    this.held = held;
    this.sending.set(false);
    if (allTaken) {
      void closeSrSheet(from);
    }
  }

  private text(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params) as string;
  }
}
