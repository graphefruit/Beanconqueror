import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonModalToken,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { LagCardComponent } from '../../../components/ui/lag-card/lag-card.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { announceStep } from '../../settings/group/open-choice';
import { closeMachineSheet } from './machine-sheet';
import { LagTexts } from './machine-texts';

/** What the lag sheet closes with: a value set by hand, or a reset. */
export type LagAnswer = { set: number } | 'reset';

/**
 * One lag in a sheet: a learned one as its card with Reset, one the user
 * sets with a stepper and Save. Nothing is stored here; the page stores the
 * answer.
 */
@Component({
  selector: 'app-machine-lag-sheet',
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
    IonTitle,
    IonContent,
    IonFooter,
  ],
  styleUrl: './machine-lag-sheet.component.scss',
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
        <ion-title>
          <span role="heading" aria-level="1">{{ texts().label }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @if (stepper()) {
        <div class="m-card stepper">
          <div class="bq-stepper-row">
            <span class="bq-stepper-label">{{
              'PREPARATION_MACHINE_LAG' | translate
            }}</span>
            <app-stepper
              [label]="'PREPARATION_MACHINE_LAG' | translate"
              [value]="value()"
              [min]="min()"
              [max]="2"
              [step]="0.05"
              unit="s"
              (valueChange)="value.set($event ?? min())"
              (announce)="say($event)"
            />
          </div>
        </div>
      } @else {
        <app-lag-card
          cardId="sheet"
          [title]="texts().title"
          [origin]="texts().origin"
          [misses]="misses()"
          [alt]="texts().alt"
          [hint]="texts().hint"
          [resetLabel]="texts().reset"
          (resetTapped)="answer('reset')"
        />
      }
    </ion-content>
    @if (stepper()) {
      <ion-footer class="m-foot">
        <button
          type="button"
          class="m-primary"
          (click)="answer({ set: value() })"
        >
          {{ 'SAVE' | translate }}
        </button>
      </ion-footer>
    }
  `,
})
export class MachineLagSheetComponent {
  public readonly texts = input.required<LagTexts>();
  public readonly misses = input<readonly number[]>([]);
  /** Set by hand with a stepper instead of showing the card. */
  public readonly stepper = input(false);
  public readonly seconds = input(0);
  public readonly min = input(0);

  private readonly hostModal = inject(IonModalToken, { optional: true });
  protected readonly value = linkedSignal(() => this.seconds());
  protected readonly say = announceStep();

  public constructor() {
    addIcons({ closeOutline });
  }

  protected answer(answer: LagAnswer): void {
    void closeMachineSheet(this.hostModal, answer);
  }

  protected close(): void {
    void closeMachineSheet(this.hostModal);
  }
}
