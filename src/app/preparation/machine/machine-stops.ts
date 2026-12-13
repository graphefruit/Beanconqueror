import { inject, Injectable } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { IPreparation } from '../../../interfaces/preparation/iPreparation';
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

/** The programs of one mode, under their heading. */
export interface StopPart {
  readonly mode: StopMode;
  readonly title: string;
  readonly stops: readonly ShownStop[];
}

const MODE_KEYS: Record<StopMode, string> = {
  barista: 'PREPARATION_MACHINE_STOP_BARISTA',
  brew: 'PREPARATION_MACHINE_STOP_BREW',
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
  last: {
    label: 'PREPARATION_MACHINE_STOP_START_LAST',
    hint: 'PREPARATION_MACHINE_STOP_START_LAST_HINT',
    single: 'PREPARATION_MACHINE_STOP_START_LAST_HINT_SINGLE',
  },
};

/**
 * "Stop at weight" of a machine for its page (V5 T7): its programs per mode
 * read from the stored settings and shots, a program set in a sheet, and
 * what a new brew starts from. How a lag is learned is not touched.
 */
@Injectable({ providedIn: 'root' })
export class MachineStops {
  private readonly shots = inject(BaristamodeBrewStore);
  private readonly translate = inject(TranslateService);
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService);
  private readonly writes = inject(MachineWrites);
  private readonly choice = openChoice();

  /**
   * The parts of the machine of `preparation`; reads the stores' signals.
   * `doses`: what a Sanremo YOU answered for its programs' volumes.
   */
  public parts(preparation: Method, doses: unknown = null): StopPart[] {
    const language = this.language();
    const shown = stopEntries(
      preparation.connectedPreparationDevice,
      this.shots.entries(),
      preparation.config.uuid,
    ).map((entry) => ({
      entry,
      texts: stopTexts(
        entry,
        this.t,
        language,
        programVolume(doses, entry.program),
      ),
    }));
    return (['barista', 'brew'] as const)
      .map((mode) => ({
        mode,
        title: this.t(MODE_KEYS[mode]),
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
    const answer = await openMachineSheet<StopAnswer>(
      this.modalController,
      this.tablet.tablet(),
      MachineStopSheetComponent,
      {
        title: texts.label,
        mode: this.t(MODE_KEYS[entry.mode]),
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
      `${texts.label}, ${this.t(MODE_KEYS[entry.mode])}`,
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
            key: 'PREPARATION_MACHINE_LAG_RESET_UNDO',
            params: {
              seconds: secondsText(entry.lag.reset, this.language()),
            },
          }
        : undefined,
    );
  }

  private readonly t = (key: string, params?: Record<string, unknown>) =>
    this.translate.instant(key, params) as string;

  private language(): string {
    return (
      this.translate.getCurrentLang() ||
      this.translate.getFallbackLang() ||
      'en'
    );
  }
}
