import { NgTemplateOutlet } from '@angular/common';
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
  IonContent,
  IonFooter,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonToggle,
  ModalController,
  RadioGroupCustomEvent,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, trashOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { SheetHeadComponent } from '../../components/ui/sheet-head/sheet-head.component';
import { StepperComponent } from '../../components/ui/stepper/stepper.component';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import {
  SANREMO_EXITS_PER_STAGE,
  SANREMO_STAGE_MODE,
  SanremoProfileExit,
  SanremoProfileStage,
} from '../../stores/sanremo/profile-codec';
import {
  editBounds,
  exitValue,
  limitStart,
  SanremoStageField,
  SanremoStageUnit,
  stageBounds,
  stageUnit,
  stageValue,
  usedExits,
  withExit,
  withoutExit,
  withStageMode,
  withStageTemperature,
  withStageValue,
} from '../../stores/sanremo/profile-edit-rules';
import { exitKindKey, exitText } from '../../stores/sanremo/profile-text-rules';
import { announceStep } from '../settings/group/open-choice';
import { SrExitSheetComponent } from './sr-exit-sheet.component';
import { closeSrSheet, openSrSheet, SR_APPLY, SR_DELETE } from './sr-sheet';
import { srText } from './sr-text';

const MODES = [
  {
    value: SANREMO_STAGE_MODE.pressure,
    label: 'SANREMO_PROFILE_MODE_PRESSURE',
  },
  { value: SANREMO_STAGE_MODE.flow, label: 'SANREMO_PROFILE_MODE_FLOW' },
  { value: SANREMO_STAGE_MODE.duty, label: 'SANREMO_PROFILE_MODE_POWER' },
  { value: SANREMO_STAGE_MODE.pulse, label: 'SANREMO_PROFILE_MODE_PULSE' },
];

const UNIT_SAID: Readonly<Record<SanremoStageUnit, string>> = {
  bar: 'SANREMO_PROFILE_UNIT_BAR_SAID',
  'ml/s': 'SANREMO_PROFILE_UNIT_FLOW_SAID',
  '%': 'SANREMO_PROFILE_UNIT_PERCENT_SAID',
};

function unitOf(
  mode: number,
  field: 'target' | 'limit',
): readonly [string, string] {
  const unit = stageUnit(mode, field);
  return [unit, UNIT_SAID[unit]];
}

const SECONDS = ['s', 'SANREMO_PROFILE_UNIT_S_SAID'] as const;

interface StepperField {
  readonly field: SanremoStageField;
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit: string;
  readonly unitName: string;
  readonly off: boolean | null;
}

/**
 * One stage of a profile (K9 "Stufe"): what it regulates, target, course,
 * ramp, limit, own temperature from stage 2 on, and up to three end
 * conditions. Edits a copy; closes with the stage or with "delete".
 */
@Component({
  selector: 'app-sr-stage-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    NgTemplateOutlet,
    SheetHeadComponent,
    TranslatePipe,
    StepperComponent,
    IonButton,
    IonContent,
    IonFooter,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonToggle,
  ],
  styleUrl: './sr-sheet.scss',
  templateUrl: './sr-stage-sheet.component.html',
  styles: `
    .shape-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--bq-space-1) var(--bq-space-3);
      width: 100%;
      padding-block: var(--bq-space-2);
    }

    /* Sprung | Linear: 38 high, the chosen part white; 44 to tap. */
    .segment {
      display: inline-flex;
      padding: 2px;
      border: 1px solid var(--bq-border-strong);
      border-radius: var(--bq-radius-pill);
      background: var(--bq-surface-icon);
    }

    .segment button {
      position: relative;
      min-height: 32px;
      padding: 0 var(--bq-space-3);
      border: 0;
      border-radius: var(--bq-radius-pill);
      background: none;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-caption);
      font-weight: 600;
      cursor: pointer;
    }

    .segment button::after {
      content: '';
      position: absolute;
      inset: -6px 0;
    }

    .segment button[aria-checked='true'] {
      border: 1px solid var(--bq-border-strong);
      background: var(--bq-segment-selected);
      box-shadow: var(--bq-shadow-segment);
    }

    .segment button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
    }

    .sr-add ion-icon {
      margin-inline-end: var(--bq-space-3);
      color: var(--bq-text-accent);
    }

    .sr-add .sr-label {
      color: var(--bq-text-accent);
    }
  `,
})
export class SrStageSheetComponent {
  private readonly translate = inject(TranslateService);
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;

  public readonly stage = input.required<SanremoProfileStage>();
  /** Counted from 0. */
  public readonly index = input.required<number>();
  /** How many stages the profile has; the last one cannot be deleted. */
  public readonly count = input.required<number>();
  public readonly language = input.required<string>();

  protected readonly announce = announceStep();
  protected readonly modes = MODES;
  protected readonly draft = linkedSignal(() => this.stage());
  protected readonly title = computed(
    () =>
      this.translate.instant('SANREMO_PROFILE_STAGE_TITLE', {
        n: this.index() + 1,
      }) as string,
  );
  protected readonly linear = computed(() => this.draft().shape === 1);
  protected readonly ownTemperature = computed(() => this.draft().opt16 > 0);
  protected readonly target = computed(() =>
    this.stepper(
      'target',
      'SANREMO_PROFILE_TARGET',
      unitOf(this.draft().mode, 'target'),
    ),
  );
  protected readonly pulse = computed(
    () => this.draft().mode === SANREMO_STAGE_MODE.pulse,
  );
  protected readonly ramp = computed(() =>
    this.stepper(
      'ramp',
      this.pulse() ? 'SANREMO_PROFILE_PULSE_POUR' : 'SANREMO_PROFILE_RAMP',
      SECONDS,
    ),
  );
  protected readonly pause = computed(() =>
    this.stepper('pause', 'SANREMO_PROFILE_PULSE_PAUSE', SECONDS),
  );
  protected readonly limit = computed(() =>
    this.stepper(
      'limit',
      this.draft().mode === SANREMO_STAGE_MODE.pressure
        ? 'SANREMO_PROFILE_MAX_FLOW'
        : 'SANREMO_PROFILE_MAX_PRESSURE',
      unitOf(this.draft().mode, 'limit'),
    ),
  );
  protected readonly temperature = computed(() =>
    this.stepper('temperature', 'SANREMO_PROFILE_OWN_TEMPERATURE', [
      '°C',
      'SANREMO_PROFILE_UNIT_C_SAID',
    ]),
  );
  protected readonly exits = computed(() =>
    usedExits(this.draft()).map(({ index, exit }) => {
      const label = this.translate.instant(exitKindKey(exit.kind)) as string;
      const value = srText(
        this.translate,
        exitText(exit.kind, exitValue(exit), this.language()),
      );
      return { index, exit, label, value, said: `${label}, ${value}` };
    }),
  );
  protected readonly canAddExit = computed(
    () => this.exits().length < SANREMO_EXITS_PER_STAGE,
  );

  public constructor() {
    addIcons({ addOutline, trashOutline });
  }

  private stepper(
    field: SanremoStageField,
    label: string,
    [unit, unitName]: readonly [string, string],
  ): StepperField {
    const stage = this.draft();
    const stored = stageValue(stage, field);
    const offable = field === 'limit' && !this.pulse();
    const value = offable && stored === 0 ? limitStart(stage.mode) : stored;
    const bounds = editBounds(stageBounds(stage, field), value);
    return {
      field,
      label: this.translate.instant(label) as string,
      value,
      ...bounds,
      unit,
      unitName: this.translate.instant(unitName) as string,
      off: offable ? stored === 0 : null,
    };
  }

  protected setMode(event: RadioGroupCustomEvent<number>): void {
    this.draft.update((stage) => withStageMode(stage, event.detail.value));
  }

  protected setShape(shape: number): void {
    this.draft.update((stage) => ({ ...stage, shape }));
  }

  protected setValue(field: SanremoStageField, value: number | null): void {
    this.draft.update((stage) => withStageValue(stage, field, value ?? 0));
  }

  protected setTemperature(on: boolean): void {
    this.draft.update((stage) => withStageTemperature(stage, on));
  }

  protected async editExit(index: number | null): Promise<void> {
    const exit = index === null ? null : this.draft().exits[index];
    const { data, role } = await openSrSheet<SanremoProfileExit>(
      this.modalController,
      this.tablet(),
      SrExitSheetComponent,
      { exit },
      this.translate.instant('SANREMO_PROFILE_EXIT_TITLE') as string,
    );
    if (role === SR_APPLY && data) {
      this.draft.update((stage) => withExit(stage, index, data));
    } else if (role === SR_DELETE && index !== null) {
      this.draft.update((stage) => withoutExit(stage, index));
    }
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
