import { inject, Service } from '@angular/core';

import { BrewFlow } from '../../classes/brew/brewFlow';
import { errorSummary } from '../../classes/log/logSummary';
import { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UILog } from '../../services/uiLog';
import { DeepReadonly } from '../core/read-only';
import { flowProfileInUse, hasFlowData } from './baristamode-brew-rules';
import { BaristamodeBrewStore, toLegacyShot } from './baristamode-brew.store';

export interface RecordedShot {
  readonly shot: DeepReadonly<IBaristamodeBrew>;
  /** The shot had a flow profile, and it could not be kept with the shot. */
  readonly flowProfileLost: boolean;
}

/**
 * The writes of the barista mode's shots. A failed save of the collection has
 * been reported by it; messages, toasts and the upload stay with the caller.
 */
@Service()
export class BaristamodeBrewCommands {
  private readonly shots = inject(BaristamodeBrewStore);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiLog = inject(UILog);

  /**
   * Stores a finished shot, then its flow profile in a file named by the
   * uuid the shot got. Resolves undefined when the shot was not saved.
   */
  public async recordShot(
    shot: IBaristamodeBrew,
    flowProfile: BrewFlow,
  ): Promise<RecordedShot | undefined> {
    const uuid = await this.shots.add(shot);
    const added = uuid === undefined ? undefined : this.find(uuid);
    if (!added) {
      return undefined;
    }
    if (!hasFlowData(flowProfile)) {
      return { shot: added, flowProfileLost: false };
    }
    const path = toLegacyShot(added).getGraphPath();
    try {
      await this.uiFileHelper.replaceInternalFileFromText(
        JSON.stringify(flowProfile),
        path,
      );
    } catch (error) {
      this.uiLog.error(
        'Barista mode - flow profile of the shot not written',
        errorSummary(error),
      );
      return { shot: added, flowProfileLost: true };
    }
    // When this fails, the file stays: nothing points to it, but the graph is not gone.
    const linked = await this.shots.update(uuid, (stored) => {
      stored.flow_profile = path;
    });
    return { shot: this.find(uuid) ?? added, flowProfileLost: !linked };
  }

  /**
   * Removes the shot, then its flow profile file unless another stored shot
   * still points to it. Resolves whether the shot was removed; a file that
   * could not be removed is only logged, as nothing points to it any more.
   */
  public async deleteShot(uuid: string): Promise<boolean> {
    const flowProfile = this.find(uuid)?.flow_profile;
    if (!(await this.shots.remove(uuid))) {
      return false;
    }
    if (flowProfile && !flowProfileInUse(this.shots.entries(), flowProfile)) {
      try {
        await this.uiFileHelper.deleteInternalFile(flowProfile);
      } catch (error) {
        // After an import the shot can name a file that was never there.
        this.uiLog.error(
          'Barista mode - flow profile of the deleted shot not removed',
          errorSummary(error),
        );
      }
    }
    return true;
  }

  /** Keeps the id visualizer.coffee gave the uploaded shot. */
  public setVisualizerId(uuid: string, visualizerId: string): Promise<boolean> {
    return this.shots.update(uuid, (shot) => {
      shot.customInformation = {
        ...shot.customInformation,
        visualizer_id: visualizerId,
      };
    });
  }

  private find(uuid: string): DeepReadonly<IBaristamodeBrew> | undefined {
    return this.shots.entries().find((shot) => shot.config.uuid === uuid);
  }
}
