import { inject, Injectable } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { BaristamodeBrewStore } from '../../../stores/baristamode/baristamode-brew.store';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  lagEntries,
  LagEntry,
  secondsText,
} from '../../../stores/preparations/machine-rules';
import {
  LagAnswer,
  MachineLagSheetComponent,
} from './machine-lag-sheet.component';
import { openMachineSheet } from './machine-sheet';
import { lagTexts, LagTexts } from './machine-texts';
import { MachineWrites } from './machine-writes';

type Method = DeepReadonly<IPreparation>;

/** A lag with what the page says about it. */
export interface ShownLag {
  readonly entry: LagEntry;
  readonly texts: LagTexts;
}

/**
 * The lags of a machine for its page: read from the stored shots, set by
 * hand in a sheet, reset with Undo. How a lag is learned is not touched.
 */
@Injectable({ providedIn: 'root' })
export class MachineLags {
  private readonly brews = inject(BrewUsageStore);
  private readonly shots = inject(BaristamodeBrewStore);
  private readonly translate = inject(TranslateService);
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService);
  private readonly writes = inject(MachineWrites);

  /** The lags of the machine of `preparation`; reads the stores' signals. */
  public of(preparation: Method): ShownLag[] {
    const uuid = preparation.config.uuid;
    const t = (key: string, params?: Record<string, unknown>) =>
      this.translate.instant(key, params) as string;
    return lagEntries(
      preparation.connectedPreparationDevice,
      this.brews.storedBrewsOf('method_of_preparation', uuid),
      this.shots.entries(),
      uuid,
    ).map((entry) => ({
      entry,
      texts: lagTexts(entry, t, this.language()),
    }));
  }

  /** Sets a lag back to the value its machine starts with, with Undo. */
  public reset(preparation: Method, entry: LagEntry): Promise<void> {
    const seconds = secondsText(entry.reset, this.language());
    return this.writes.resetLag(preparation, entry.param, entry.reset, {
      key: 'PREPARATION_MACHINE_LAG_RESET_UNDO',
      params: { seconds },
    });
  }

  /**
   * Opens a lag in a sheet: a learned one as its card, one set by hand with
   * a stepper. Stores what the sheet answers.
   */
  public async open(
    preparation: Method,
    lag: ShownLag,
    stepper: boolean,
  ): Promise<void> {
    const answer = await openMachineSheet<LagAnswer>(
      this.modalController,
      this.tablet.tablet(),
      MachineLagSheetComponent,
      {
        texts: lag.texts,
        misses: lag.entry.misses,
        stepper,
        seconds: lag.entry.seconds,
        min: lag.entry.min,
      },
      lag.texts.label,
    );
    if (answer === 'reset') {
      await this.reset(preparation, lag.entry);
    } else if (answer) {
      await this.writes.lag(preparation, lag.entry.param, answer.set);
    }
  }

  private language(): string {
    return this.translate.currentLang || this.translate.defaultLang || 'en';
  }
}
