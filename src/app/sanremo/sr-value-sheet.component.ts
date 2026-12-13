import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
  IonInput,
  IonItem,
  IonList,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { StepperComponent } from '../../components/ui/stepper/stepper.component';
import { EditBounds } from '../../stores/sanremo/profile-edit-rules';
import { announceStep } from '../settings/group/open-choice';
import { closeSrSheet, SR_APPLY } from './sr-sheet';

/** The value a sheet edits: a number with its bounds, or a name. */
export type SrValue =
  | {
      readonly kind: 'number';
      readonly value: number;
      readonly bounds: EditBounds;
      readonly unit: string;
      readonly unitName: string;
      /** 0 stands for off, e.g. a stop volume. */
      readonly canSwitchOff: boolean;
    }
  | {
      readonly kind: 'text';
      readonly value: string;
      readonly maxLength: number;
    };

/**
 * One value of a profile: a stepper or a name field, a note below and
 * "Apply". Closes with the new value; nothing is stored here.
 */
@Component({
  selector: 'app-sr-value-sheet',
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
    IonInput,
    IonItem,
    IonList,
    IonToolbar,
  ],
  styleUrl: './sr-sheet.scss',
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
        <h1 class="sr-sheet-title">{{ title() }}</h1>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="sr-body">
        <ion-list class="bq-rows" inset>
          @if (number(); as field) {
            <ion-item>
              <div class="bq-stepper-row">
                <span class="bq-stepper-label" aria-hidden="true">{{
                  title()
                }}</span>
                <app-stepper
                  class="outline"
                  data-sr-focus
                  [label]="title()"
                  [value]="shownNumber()"
                  [off]="off()"
                  [min]="field.bounds.min"
                  [max]="field.bounds.max"
                  [step]="field.bounds.step"
                  [unit]="field.unit"
                  [unitName]="field.unitName"
                  (valueChange)="setNumber($event)"
                  (announce)="announce($event)"
                />
              </div>
            </ion-item>
          } @else {
            <ion-item>
              <ion-input
                data-sr-focus
                label-placement="stacked"
                [label]="title()"
                [value]="text()"
                [maxlength]="maxLength()"
                [errorText]="'NAME_REQUIRED' | translate"
                required
                (ionInput)="text.set($event.detail.value ?? '')"
              />
            </ion-item>
          }
        </ion-list>
        @if (note()) {
          <p class="sr-note">{{ note() }}</p>
        }
      </div>
    </ion-content>
    <ion-footer class="ion-no-border">
      <div class="sr-foot">
        <ion-button
          class="bq-primary main"
          color="accent"
          [disabled]="blank()"
          (click)="apply($event.target)"
        >
          {{ applyLabel() | translate }}
        </ion-button>
      </div>
    </ion-footer>
  `,
})
export class SrValueSheetComponent {
  public readonly title = input.required<string>();
  public readonly field = input.required<SrValue>();
  public readonly note = input('');
  /** Text key of the main button, when it does more than take the value. */
  public readonly applyLabel = input('SANREMO_PROFILE_APPLY');

  protected readonly announce = announceStep();
  protected readonly number = computed(() => {
    const field = this.field();
    return field.kind === 'number' ? field : null;
  });
  protected readonly maxLength = computed(() => {
    const field = this.field();
    return field.kind === 'text' ? field.maxLength : null;
  });
  private readonly picked = signal<number | null | undefined>(undefined);
  protected readonly text = linkedSignal(() => {
    const field = this.field();
    return field.kind === 'text' ? field.value : '';
  });

  /** What the stepper shows; off keeps the last value to come back to. */
  protected readonly shownNumber = computed(() => {
    const field = this.number();
    const picked = this.picked();
    if (typeof picked === 'number') {
      return picked;
    }
    return field && field.value > 0
      ? field.value
      : (field?.bounds.max ?? 0) / 2;
  });
  protected readonly off = computed(() => {
    const field = this.number();
    if (!field?.canSwitchOff) {
      return null;
    }
    const picked = this.picked();
    return picked === undefined ? field.value === 0 : picked === null;
  });
  protected readonly blank = computed(
    () => this.field().kind === 'text' && this.text().trim() === '',
  );

  public constructor() {
    addIcons({ closeOutline });
  }

  protected setNumber(value: number | null): void {
    this.picked.set(value);
  }

  protected close(from: EventTarget | null): void {
    void closeSrSheet(from);
  }

  protected apply(from: EventTarget | null): void {
    const field = this.field();
    if (field.kind === 'text') {
      void closeSrSheet(from, this.text().trim(), SR_APPLY);
      return;
    }
    void closeSrSheet(from, this.off() ? 0 : this.shownNumber(), SR_APPLY);
  }
}
