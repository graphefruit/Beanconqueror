import { inject, Service } from '@angular/core';

import type { Shot } from '../../brew-session/brew-session';
import BaristamodeBrew from '../../classes/brew/baristamodeBrew';
import { sanremoProgramNamed } from '../../classes/preparationDevice/sanremo/sanremo-programs';
import { storedOrReported } from '../../classes/storedOrReported';
import { UIAlert } from '../../services/uiAlert';
import { UILog } from '../../services/uiLog';
import { VisualizerService } from '../../services/visualizerService/visualizer-service.service';
import { withLearnedLag } from '../preparations/machine-rules';
import { PreparationCommands } from '../preparations/preparation-commands';
import { SettingsStore } from '../settings/settings.store';
import { shotFields, type ShotAtItsEnd } from './barista-shot-rules';
import {
  BaristamodeBrewCommands,
  type RecordedShot,
} from './baristamode-brew-commands';
import { toLegacyShot } from './baristamode-brew.store';

/**
 * Keeps the shots of the barista mode: each with its graph, the lag that its program learns from
 * it, and what Visualizer gets. It belongs to no page, so a shot is kept whole also where its page
 * is left in the moment it ends.
 */
@Service()
export class BaristaShotRecorder {
  private readonly shots = inject(BaristamodeBrewCommands);
  private readonly preparations = inject(PreparationCommands);
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly visualizer = inject(VisualizerService);

  /**
   * To be called with each shot that its session tells as stopped. Resolves with the shot as it is
   * stored, or undefined when it was not, which the user knows then.
   */
  public async record(
    shot: Shot,
    end: ShotAtItsEnd,
  ): Promise<RecordedShot | undefined> {
    // Not awaited: the shot waits for no answer to what the user is told about its lag.
    void this.learn(shot, end.preparation);
    const recorded = await this.store(shot, end);
    if (!recorded) {
      return undefined;
    }
    if (recorded.flowProfileLost) {
      void this.uiAlert.showMessage(
        'BARISTAMODE_SHOT_GRAPH_NOT_SAVED',
        'CARE',
        undefined,
        true,
      );
    }
    this.send(recorded.shot);
    return recorded;
  }

  /** The next shot of its program is stopped with that lag. */
  private async learn(
    { program, lesson }: Shot,
    preparation: string,
  ): Promise<void> {
    const learner = sanremoProgramNamed(program);
    if (!learner || lesson?.of !== 'machine' || lesson.lag === lesson.used) {
      return;
    }
    this.uiLog.log(
      `[BBW] Auto-adjusting Lag Time from ${lesson.used} to ${lesson.lag}`,
    );
    try {
      await storedOrReported(this.uiAlert, () =>
        this.preparations.saveConnectedDevice(preparation, (device) =>
          withLearnedLag(device, learner.number, lesson),
        ),
      );
    } catch (error) {
      this.uiLog.error('Sanremo lag time could not be learned', error);
    }
  }

  private async store(
    shot: Shot,
    end: ShotAtItsEnd,
  ): Promise<RecordedShot | undefined> {
    let recorded: RecordedShot | undefined;
    await storedOrReported(this.uiAlert, async () => {
      recorded = await this.shots.recordShot(
        Object.assign(new BaristamodeBrew(), shotFields(shot, end)),
        shot.flow,
      );
      return recorded !== undefined;
    });
    return recorded;
  }

  /** A shot without a graph is nothing to Visualizer. */
  private send(shot: RecordedShot['shot']): void {
    const { visualizer_active, visualizer_upload_automatic } = this.settings();
    if (!visualizer_active || !visualizer_upload_automatic) {
      this.uiLog.log('Visualizer not active or upload automatic not activated');
      return;
    }
    if (!shot.flow_profile) {
      this.uiLog.log('No flow profile given, dont upload');
      return;
    }
    this.uiLog.log('Upload shot to visualizer');
    this.visualizer
      .uploadBaristamodeBrewToVisualizer(toLegacyShot(shot))
      // It has told the user and the log by itself.
      .catch(() => undefined);
  }
}
