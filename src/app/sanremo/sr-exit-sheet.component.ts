import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonToolbar,
  RadioGroupCustomEvent,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline, trashOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { StepperComponent } from '../../components/ui/stepper/stepper.component';
import { SanremoProfileExit } from '../../stores/sanremo/profile-codec';
import {
  defaultExit,
  editBounds,
  exitBounds,
  exitValue,
  exitWithValue,
} from '../../stores/sanremo/profile-edit-rules';
import {
  EDITABLE_EXITS,
  exitKindKey,
} from '../../stores/sanremo/profile-text-rules';
import { announceStep } from '../settings/group/open-choice';
import { closeSrSheet, SR_APPLY, SR_DELETE } from './sr-sheet';

const UNITS: Readonly<Record<number, readonly [string, string]>> = {
  1: ['s', 'SANREMO_PROFILE_UNIT_S_SAID'],
  2: ['ml', 'SANREMO_PROFILE_UNIT_ML_SAID'],
  7: ['ml', 'SANREMO_PROFILE_UNIT_ML_SAID'],
  3: ['bar', 'SANREMO_PROFILE_UNIT_BAR_SAID'],
  4: ['bar', 'SANREMO_PROFILE_UNIT_BAR_SAID'],
  5: ['ml/s', 'SANREMO_PROFILE_UNIT_FLOW_SAID'],
  6: ['ml/s', 'SANREMO_PROFILE_UNIT_FLOW_SAID'],
  8: ['g', 'SANREMO_PROFILE_UNIT_G_SAID'],
  9: ['g', 'SANREMO_PROFILE_UNIT_G_SAID'],
};

/**
 * One end condition of a stage: what is measured and the value. A new one
 * starts with the usual value of its kind; "Delete" only for one that exists.
 */
@Component({
  selector: 'app-sr-exit-sheet',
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
    IonRadio,
    IonRadioGroup,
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
        <h1 class="sr-sheet-title">
          {{ 'SANREMO_PROFILE_EXIT_TITLE' | translate }}
        </h1>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="sr-body">
        <h2 class="bq-section-title sr-section-first" id="sr-exit-kind">
          {{ 'SANREMO_PROFILE_EXIT_KIND' | translate }}
        </h2>
        <ion-list class="bq-rows" inset>
          <ion-radio-group
            aria-labelledby="sr-exit-kind"
            [value]="draft().kind"
            (ionChange)="setKind($event)"
          >
            @for (kind of kinds; track kind.value) {
              <ion-item>
                <ion-radio
                  [value]="kind.value"
                  justify="start"
                  labelPlacement="end"
                  [attr.data-sr-focus]="kind.value === draft().kind ? '' : null"
                  >{{ kind.label | translate }}</ion-radio
                >
              </ion-item>
            }
          </ion-radio-group>
        </ion-list>
        <ion-list class="bq-rows sr-gap" inset>
          <ion-item>
            <div class="bq-stepper-row">
              <span class="bq-stepper-label" aria-hidden="true">{{
                valueLabel()
              }}</span>
              <app-stepper
                [label]="valueLabel()"
                [value]="value()"
                [min]="bounds().min"
                [max]="bounds().max"
                [step]="bounds().step"
                [unit]="unit()[0]"
                [unitName]="unit()[1] | translate"
                (valueChange)="setValue($event)"
                (announce)="announce($event)"
              />
            </div>
          </ion-item>
        </ion-list>
      </div>
    </ion-content>
    <ion-footer class="ion-no-border">
      <div class="sr-foot">
        @if (exit()) {
          <ion-button
            class="bq-text danger"
            fill="clear"
            (click)="remove($event.target)"
          >
            <ion-icon slot="start" name="trash-outline" aria-hidden="true" />
            {{ 'DELETE' | translate }}
          </ion-button>
        }
        <ion-button
          class="bq-primary main"
          color="accent"
          (click)="apply($event.target)"
        >
          {{ 'SANREMO_PROFILE_APPLY' | translate }}
        </ion-button>
      </div>
    </ion-footer>
  `,
  styles: `
    .sr-gap {
      margin-top: var(--bq-space-3);
    }
  `,
})
export class SrExitSheetComponent {
  private readonly translate = inject(TranslateService);

  /** The condition edited; null for a new one. */
  public readonly exit = input<SanremoProfileExit | null>(null);

  protected readonly announce = announceStep();
  protected readonly kinds = EDITABLE_EXITS.map((value) => ({
    value,
    label: exitKindKey(value),
  }));
  protected readonly draft = linkedSignal<SanremoProfileExit>(
    () => this.exit() ?? defaultExit(EDITABLE_EXITS[0]),
  );
  protected readonly value = computed(() => exitValue(this.draft()));
  protected readonly bounds = computed(() =>
    editBounds(exitBounds(this.draft().kind), this.value()),
  );
  protected readonly unit = computed(
    () => UNITS[this.draft().kind] ?? UNITS[1],
  );
  protected readonly valueLabel = computed(
    () => this.translate.instant(exitKindKey(this.draft().kind)) as string,
  );

  public constructor() {
    addIcons({ closeOutline, trashOutline });
  }

  protected setKind(event: RadioGroupCustomEvent<number>): void {
    const kind = event.detail.value;
    if (kind !== this.draft().kind) {
      this.draft.set(defaultExit(kind));
    }
  }

  protected setValue(value: number | null): void {
    this.draft.update((exit) => exitWithValue(exit, value ?? 0));
  }

  protected close(from: EventTarget | null): void {
    void closeSrSheet(from);
  }

  protected remove(from: EventTarget | null): void {
    void closeSrSheet(from, undefined, SR_DELETE);
  }

  protected apply(from: EventTarget | null): void {
    void closeSrSheet(from, this.draft(), SR_APPLY);
  }
}
