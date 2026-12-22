import { inject, Service } from '@angular/core';

import { Brew } from '../../classes/brew/brew';
import {
  StorageAddOptions,
  StorageWriteOptions,
} from '../../classes/storageClass';
import { IBrew } from '../../interfaces/brew/iBrew';
import { ICupping } from '../../interfaces/cupping/iCupping';
import { IFlavor } from '../../interfaces/flavor/iFlavor';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UILog } from '../../services/uiLog';
import { StoreHub, writesInTurn } from '../core/store-hub';
import { formerBestBrews } from './brew-command-rules';
import { StoredBrew } from './brew-overview-rules';
import { toLegacyBrew } from './brew-overview.store';
import { applyFlowCut, FlowCutBrewFields, FlowCutSave } from './flow-cut-rules';

/**
 * The writes of the brew forms, the brew list, its cards and the brew detail.
 * The writes but `add` and `update` change the brew as it is stored when the
 * write runs, not a brew on the screen. Each resolves whether it was saved;
 * when not, the stored brews are as they were. Asking, toasts and tracking
 * stay with the caller. Deleting goes through `DeleteCommands`.
 */
@Service()
export class BrewCommands {
  private readonly brews = inject(UIBrewStorage);
  private readonly uiLog = inject(UILog);
  /**
   * A change right after a new brew finds it stored; none reads the brews
   * while an import replaces them.
   */
  private readonly inTurn = writesInTurn(inject(StoreHub));

  /**
   * Stores a new brew, or the copy of one to repeat. The entry resolved is the
   * stored brew, or only what would have been stored when it was not saved.
   */
  public add(
    brew: Brew,
    options: StorageAddOptions = {},
  ): Promise<{ entry: Brew; saved: boolean }> {
    return this.inTurn(() => this.brews.addAndConfirm(brew, options));
  }

  /**
   * Stores the brew of the edit form in place of the stored one. The upload of
   * a new brew goes on after its form has closed: an id that the stored one got
   * from Visualizer meanwhile stays, and `brew` gets it for the next upload.
   */
  public update(
    brew: Brew,
    options: StorageWriteOptions = {},
  ): Promise<boolean> {
    return this.inTurn(() => {
      const stored = this.brews.getByUUID(brew.config.uuid) as
        IBrew | undefined;
      const visualizerId = stored?.customInformation?.visualizer_id;
      if (visualizerId) {
        brew.customInformation.visualizer_id = visualizerId;
      }
      return this.brews.update(brew, options);
    });
  }

  public setFavourite(uuid: string, favourite: boolean): Promise<boolean> {
    return this.change(uuid, (brew) => {
      brew.favourite = favourite;
    });
  }

  /**
   * With one save: the other brews of its bean lose the mark when the brew
   * gets it.
   */
  public setBestBrew(uuid: string, best: boolean): Promise<boolean> {
    return this.change(
      uuid,
      (brew) => {
        brew.best_brew = best;
      },
      (brew) =>
        best
          ? formerBestBrews(this.brews.getRawEntries(), brew.bean, uuid).map(
              (other) => {
                const former = this.copyOf(other);
                former.best_brew = false;
                return former;
              },
            )
          : [],
    );
  }

  /** The rating and note the user gave in the rating dialog. */
  public rate(uuid: string, rating: number, note: string): Promise<boolean> {
    return this.change(uuid, (brew) => {
      brew.rating = rating;
      brew.note = note;
    });
  }

  /** The id of the shot the brew was uploaded as to Visualizer. */
  public setVisualizerId(uuid: string, visualizerId: string): Promise<boolean> {
    return this.change(uuid, (brew) => {
      brew.customInformation.visualizer_id = visualizerId;
    });
  }

  /** The tasting and aromas of the cupping dialog; the rest stays as stored. */
  public setCupping(
    uuid: string,
    cupping: Readonly<ICupping>,
    flavor: Readonly<IFlavor>,
  ): Promise<boolean> {
    return this.change(uuid, (brew) => {
      brew.cupping = structuredClone(cupping);
      brew.cupped_flavor = structuredClone(flavor);
    });
  }

  /** The times and weight of a cut flow profile; the file is the caller's. */
  public cutFlow(uuid: string, cut: FlowCutSave): Promise<boolean> {
    return this.change(uuid, (brew) => {
      applyFlowCut(brew, cut);
    });
  }

  /** The values from before a cut whose flow profile could not be kept. */
  public takeBackFlowCut(
    uuid: string,
    before: FlowCutBrewFields,
  ): Promise<boolean> {
    return this.change(uuid, (brew) => {
      Object.assign(brew, before);
    });
  }

  /**
   * Changes a copy of the stored brew and saves it, with the brews `along`
   * returns for it, in one save. Writes run one after the other, so each one
   * starts from what the one before saved.
   */
  private change(
    uuid: string,
    edit: (brew: Brew) => void,
    along: (brew: Brew) => Brew[] = () => [],
  ): Promise<boolean> {
    return this.inTurn(async () => {
      try {
        if (this.brews.getByUUID(uuid) === undefined) {
          this.uiLog.error(`BrewCommands - ${uuid} not found, nothing saved`);
          return false;
        }
        const brew = this.copyOf(uuid);
        edit(brew);
        const { saved } = await this.brews.applyChanges({
          update: [brew, ...along(brew)],
        });
        return saved;
      } catch (ex) {
        this.uiLog.error('BrewCommands - Unsuccessfully', ex);
        return false;
      }
    });
  }

  private copyOf(uuid: string): Brew {
    return toLegacyBrew(this.brews.getByUUID(uuid) as StoredBrew);
  }
}
