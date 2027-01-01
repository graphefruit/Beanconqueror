import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  untracked,
  viewChild,
} from '@angular/core';

import {
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline, chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SegmentComponent } from '../../../../components/ui/segment/segment.component';
import { SentenceComponent } from '../../../../components/ui/sentence/sentence.component';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISanremoYOUParams } from '../../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import { focusAfterRender } from '../../../../services/a11y/focus-when-shown';
import { appText } from '../../../../services/i18n/app-language';
import {
  sanremoControls,
  sanremoModeFor,
  sanremoProgramOptions,
} from '../../../../stores/brews/sanremo-brew-rules';
import { positiveDecimal } from '../../../../stores/core/number-text';
import { stopOffKind } from '../../../../stores/preparations/stop-weight-rules';
import { STOP_OFF_KEYS } from '../../../preparation/machine/machine-texts';
import type {
  ChooseAtMachine,
  MachineErrand,
  MachineFacts,
  MachineSheet,
} from '../machine-face';
import { StopAtWeightComponent } from '../stop-at-weight/stop-at-weight.component';
import { stopSource } from '../stop-words';
import { withSanremoMode } from './sanremo-mode';
import { placeChoice, placeView, sanremoPlaces } from './sanremo-places';
import { programOf, programText } from './sanremo-words';

const { SLOT_CONTROLLING } = SanremoYOUMode;

const WAYS = [
  { leadsTo: 'profiles', name: 'SANREMO_BREW.PROFILES' },
  { leadsTo: 'temperatures', name: 'SANREMO_MACHINE_TEMPERATURES' },
] as const;

const MARKED = 'app-segment [aria-checked="true"]';
const PLACE_BOX = '.bq-pick';

/**
 * What can be set at a Sanremo YOU for a brew: whether the app starts it, with which program or
 * from which place of YOUmod, and at which weight it stops. Ways lead on to its profiles and
 * temperatures.
 */
@Component({
  selector: 'app-sanremo-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonIcon,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
    SegmentComponent,
    SentenceComponent,
    StopAtWeightComponent,
    TranslatePipe,
  ],
  templateUrl: './sanremo-sheet.component.html',
  styleUrl: './sanremo-sheet.component.scss',
})
export class SanremoSheetComponent implements MachineSheet<ISanremoYOUParams> {
  public readonly params = input.required<ISanremoYOUParams>();
  public readonly at = input.required<MachineFacts>();
  public readonly choose = input.required<ChooseAtMachine>();
  public readonly changed = output<ISanremoYOUParams>();
  public readonly asked = output<MachineErrand>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** It goes with the machine, or as the brew begins, also while a place is chosen. */
  private readonly destroyRef = inject(DestroyRef);
  private readonly t = appText();
  private readonly places = sanremoPlaces(() => this.at().method);
  private readonly segment =
    viewChild<SegmentComponent<SanremoYOUMode>>(SegmentComponent);

  protected readonly mode = computed(() => this.params().selectedMode);
  protected readonly isControlled = computed(() =>
    sanremoControls(this.mode()),
  );
  /** Kept while the app only records, for whoever has it start the shot again. */
  private readonly lastProgram = linkedSignal<SanremoYOUMode, SanremoYOUMode>({
    source: this.mode,
    computation: (mode, before) =>
      sanremoControls(mode) ? mode : (before?.value ?? mode),
  });

  /** The same for a weight that somebody has typed: the app looks up one of its own anew. */
  private readonly ownStop = linkedSignal<ISanremoYOUParams, number>({
    source: this.params,
    computation: ({ selectedMode, stopAtWeight }, before) => {
      const isOwn = untracked(this.at).stopFrom === 'own';
      return sanremoControls(selectedMode)
        ? isOwn
          ? stopAtWeight
          : 0
        : (before?.value ?? 0);
    },
  });

  private readonly hasPlaces = computed(
    () => this.at().names !== undefined || this.mode() === SLOT_CONTROLLING,
  );
  protected readonly programs = computed(() =>
    sanremoProgramOptions(this.hasPlaces()).map(({ value, label }) => ({
      value,
      label,
    })),
  );

  protected readonly place = computed(() =>
    this.mode() === SLOT_CONTROLLING
      ? placeView(this.params().slot, this.places(), this.t)
      : undefined,
  );

  protected readonly grams = computed(() =>
    positiveDecimal(this.params().stopAtWeight),
  );
  protected readonly source = computed(() => {
    const program = programText(this.params(), { t: this.t });
    return stopSource(this.at().stopFrom, program, { t: this.t });
  });
  protected readonly off = computed(() => {
    const program = programOf(this.mode());
    if (!program) {
      return this.t('SANREMO_BREW.PLACE_OFF');
    }
    const kind = stopOffKind(
      PreparationDeviceType.SANREMO_YOU,
      program,
      undefined,
    );
    return this.t(STOP_OFF_KEYS[kind], { program });
  });

  /** Only the machine has temperatures, and only YOUmod has profiles to load onto it. */
  protected readonly ways = computed(() => {
    const { connected, names } = this.at();
    return WAYS.filter(
      ({ leadsTo }) => connected && (leadsTo !== 'profiles' || names),
    );
  });

  constructor() {
    addIcons({ chevronDownOutline, chevronForwardOutline });
  }

  protected control(isControlled: boolean): void {
    const weight = this.ownStop();
    this.setMode(
      sanremoModeFor(isControlled, this.lastProgram()),
      isControlled && weight > 0 ? { stopAtWeight: weight } : {},
    );
  }

  /** A place without a number would start nothing: the program stays until one is chosen. */
  protected async start(mode: SanremoYOUMode): Promise<void> {
    if (mode !== SLOT_CONTROLLING || this.params().slot) {
      this.setMode(mode);
      return;
    }
    const slot = await this.askForPlace();
    if (this.destroyRef.destroyed) {
      return;
    }
    if (slot === undefined) {
      // It has marked the place with the tap.
      this.segment()?.value.set(this.mode());
    } else {
      this.setMode(mode, { slot });
    }
    this.leadFocusTo(slot === undefined ? MARKED : PLACE_BOX);
  }

  protected async choosePlace(): Promise<void> {
    const slot = await this.askForPlace();
    if (this.destroyRef.destroyed) {
      return;
    }
    if (slot !== undefined) {
      this.changed.emit({ ...this.params(), slot });
    }
    this.leadFocusTo(PLACE_BOX);
  }

  /** From the sheet that has closed: WebKit gives a key that is tapped no focus to come back to. */
  private leadFocusTo(selector: string): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(selector),
    );
  }

  private setMode(
    mode: SanremoYOUMode,
    rest: Partial<ISanremoYOUParams> = {},
  ): void {
    if (mode !== this.mode()) {
      this.changed.emit({ ...withSanremoMode(this.params(), mode), ...rest });
    }
  }

  private askForPlace(): Promise<number | undefined> {
    return this.choose()(
      placeChoice(this.params().slot, this.places(), this.t),
    );
  }
}
