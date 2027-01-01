import { inject, Injectable, signal } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { BaristamodeBrewStore } from '../../../stores/baristamode/baristamode-brew.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  secondsText,
  stopEntries,
  StopEntry,
} from '../../../stores/preparations/machine-rules';
import {
  programVolume,
  STOP_START_PARAM,
  STOP_STARTS,
  StopMode,
  stopPrograms,
  stopStart,
  StopStart,
} from '../../../stores/preparations/stop-weight-rules';
import { openChoice } from '../../settings/group/open-choice';
import { openMachineSheet } from './machine-sheet';
import {
  MachineStopSheetComponent,
  StopAnswer,
} from './machine-stop-sheet.component';
import { stopTexts, StopTexts } from './machine-texts';
import { MachineWrites } from './machine-writes';

type Method = DeepReadonly<IPreparation>;

/** A program in a mode with what the page says about it. */
export interface ShownStop {
  readonly entry: StopEntry;
  readonly texts: StopTexts;
}

/** The programs of one mode, a card of its own. */
export interface StopPart {
  readonly mode: StopMode;
  readonly stops: readonly ShownStop[];
}

/** Somebody has chosen it, or nobody has chosen anything: both begin with the last brew. */
const LAST = {
  label: 'PREPARATION_MACHINE_STOP_START_LAST',
  hint: 'PREPARATION_MACHINE_STOP_START_LAST_HINT',
  single: 'PREPARATION_MACHINE_STOP_START_LAST_HINT_SINGLE',
};

/** `single`: the hint for a machine without programs, without "same program". */
const START_KEYS: Record<
  StopStart,
  { label: string; hint: string; single: string }
> = {
  fixed: {
    label: 'PREPARATION_MACHINE_STOP_START_FIXED',
    hint: 'PREPARATION_MACHINE_STOP_START_FIXED_HINT',
    single: 'PREPARATION_MACHINE_STOP_START_FIXED_HINT_SINGLE',
  },
  bean: {
    label: 'PREPARATION_MACHINE_STOP_START_BEAN',
    hint: 'PREPARATION_MACHINE_STOP_START_BEAN_HINT',
    single: 'PREPARATION_MACHINE_STOP_START_BEAN_HINT_SINGLE',
  },
  general: LAST,
  last: LAST,
};

/**
 * "Stop at weight" of a machine for its page: its programs per mode
 * read from the stored settings and shots, a program set in a sheet, and
 * what a new brew starts from. How a lag is learned is not touched.
 */
@Injectable({ providedIn: 'root' })
export class MachineStops {
  private readonly shots = inject(BaristamodeBrewStore);
  private readonly language = appLanguage();
  private readonly t = appText();
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService);
  private readonly writes = inject(MachineWrites);
  private readonly choice = openChoice();
  /** What each Sanremo YOU answered for the volumes of its programs, by its address. */
  private readonly doses = signal<ReadonlyMap<string, unknown>>(new Map());

  /** What the machine at `address` answered last since the app started, or null. */
  public dosesAt(address: string): unknown {
    return this.doses().get(address) ?? null;
  }

  public learnDoses(address: string, doses: unknown): void {
    this.doses.update((known) => new Map(known).set(address, doses));
  }

  /**
   * The parts of the machine of `preparation`; reads the stores' signals.
   * `doses`: what a Sanremo YOU answered for its programs' volumes.
   */
  public parts(preparation: Method, doses: unknown = null): StopPart[] {
    const language = this.language();
    const device = preparation.connectedPreparationDevice;
    const shown = stopEntries(
      device,
      this.shots.entries(),
      preparation.config.uuid,
    ).map((entry) => ({
      entry,
      texts: stopTexts(entry, this.t, language, {
        volume: programVolume(doses, entry.program),
        type: device.type,
        start: stopStart(device.customParams ?? {}),
      }),
    }));
    return (['brew', 'barista'] as const)
      .map((mode) => ({
        mode,
        stops: shown.filter((stop) => stop.entry.mode === mode),
      }))
      .filter((part) => part.stops.length > 0);
  }

  /** Translation key of what new brews of `preparation` start from. */
  public startKey(preparation: Method): string {
    return START_KEYS[
      stopStart(preparation.connectedPreparationDevice.customParams ?? {})
    ].label;
  }

  /** Asks what new brews start from and stores a new answer. */
  public async chooseStart(preparation: Method): Promise<void> {
    const current = stopStart(
      preparation.connectedPreparationDevice.customParams ?? {},
    );
    const single =
      stopPrograms(preparation.connectedPreparationDevice.type)[0] === 'single';
    const chosen = await this.choice(
      this.t('PREPARATION_MACHINE_STOP_START_SHORT'),
      STOP_STARTS.map((value) => {
        const keys = START_KEYS[value];
        return {
          value,
          label: keys.label,
          hint: single ? keys.single : keys.hint,
        };
      }),
      current,
    );
    if (chosen !== undefined && chosen !== current) {
      await this.writes.param(preparation, STOP_START_PARAM, chosen);
    }
  }

  /**
   * Opens a program in its sheet and stores what changed; a reset of its lag
   * can be taken back. `volume`: what a Sanremo program is set to, in ml.
   */
  public async open(
    preparation: Method,
    stop: ShownStop,
    volume: number | undefined,
  ): Promise<void> {
    const { entry, texts } = stop;
    const device = preparation.connectedPreparationDevice;
    const start = stopStart(device.customParams ?? {});
    const words = this.sheetWords(stop);
    const answer = await openMachineSheet<StopAnswer>(
      this.modalController,
      this.tablet.tablet(),
      MachineStopSheetComponent,
      {
        ...words,
        program: texts.name,
        entry,
        lagTexts: texts.lag,
        volume,
        language: this.language(),
        type: device.type,
        // The fixed value is what a new brew falls back to otherwise.
        startNote:
          entry.mode === 'brew' && start !== 'fixed'
            ? this.t('PREPARATION_MACHINE_STOP_START_NOTE', {
                start: this.t(START_KEYS[start].label),
              })
            : '',
      },
      `${words.title}, ${words.mode}`,
    );
    if (!answer) {
      return;
    }
    await this.writes.stop(
      preparation,
      entry,
      answer,
      answer.reset
        ? {
            key: 'MACHINE_STOP.BARISTA_RESET_DONE',
            params: {
              programName: texts.name,
              seconds: secondsText(entry.lag.reset, this.language()),
            },
          }
        : undefined,
    );
  }

  /** "P1: Stop and lag" over "Brew · Program 1"; without programs the mode says it all. */
  private sheetWords({ entry, texts }: ShownStop): {
    title: string;
    mode: string;
  } {
    const names = { programName: texts.name };
    const long = { programName: texts.label };
    if (entry.mode === 'barista') {
      return {
        title: this.t('MACHINE_STOP.SHEET_TITLE_BARISTA', names),
        mode: this.t('MACHINE_STOP.BARISTA_ONLY', long),
      };
    }
    return entry.program === 'single'
      ? { title: texts.name, mode: this.t('MACHINE_STOP.TAG_BREW') }
      : {
          title: this.t('MACHINE_STOP.SHEET_TITLE', names),
          mode: this.t('MACHINE_STOP.SHEET_BREW_PROGRAM', long),
        };
  }
}
