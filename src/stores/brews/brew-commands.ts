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
import {
  applyFlowCut,
  FlowCutBrewFields,
  flowCutFields,
  FlowCutSave,
} from './flow-cut-rules';
import { FlowFiles } from './flow-files';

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
  private readonly flowFiles = inject(FlowFiles);
  private readonly uiLog = inject(UILog);
  /**
   * A change right after a new brew finds it stored; none reads the brews
   * while an import replaces them.
   */
  private readonly inTurn = writesInTurn(inject(StoreHub));

  /**
   * Stores a new brew, or the copy of one to repeat. The entry resolved is the
   * stored brew, or only what would have been stored when it was not saved. With
   * the same save the others of its bean lose the mark of the best brew to it.
   */
  public add(
    brew: Brew,
    options: StorageAddOptions = {},
  ): Promise<{ entry: Brew; saved: boolean }> {
    return this.inTurn(async () => {
      const formers = this.losingTo(brew, options.uuid ?? '');
      if (formers.length === 0) {
        return this.brews.addAndConfirm(brew, options);
      }
      const { saved, added } = await this.brews.applyChanges<Brew>(
        { add: [brew], update: formers },
        { ...options, aboutFirst: true },
      );
      return { entry: added[0] ?? brew, saved };
    });
  }

  /**
   * Stores the brew of the edit form in place of the stored one. The upload of
   * a new brew goes on after its form has closed: an id that the stored one got
   * from Visualizer meanwhile stays, and `brew` gets it for the next upload.
   * Only a brew that was not the best one before takes the mark from another:
   * nobody has said that of one that moves to another bean.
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
      const formers = stored?.best_brew
        ? []
        : this.losingTo(brew, brew.config.uuid);
      return formers.length === 0
        ? this.brews.update(brew, options)
        : this.brews
            .applyChanges(
              { update: [brew, ...formers] },
              { failedMessage: options.failedMessage, aboutFirst: true },
            )
            .then(({ saved }) => saved);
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
      (brew) => this.losingTo(brew, uuid),
    );
  }

  /** The other brews of its bean without the mark of the best one, where it has that. */
  private losingTo({ bean, best_brew }: Brew, uuid: string): Brew[] {
    return best_brew
      ? formerBestBrews(this.brews.getRawEntries(), bean, uuid).map((other) => {
          const former = this.copyOf(other);
          former.best_brew = false;
          return former;
        })
      : [];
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

  /**
   * The cut graph in the file at `path`, and the times and weight that go with
   * it. When one of them cannot be saved, both are as they were; the log says
   * where the brew could not be taken back.
   */
  public async cutFlow(
    uuid: string,
    path: string,
    cut: FlowCutSave,
  ): Promise<boolean> {
    let before: FlowCutBrewFields;
    const graph = await this.flowFiles.replace(
      path,
      cut.flowProfile,
      () =>
        this.change(uuid, (brew) => {
          before = flowCutFields(brew);
          applyFlowCut(brew, cut);
        }),
      () =>
        this.change(uuid, (brew) => {
          Object.assign(brew, before);
        }),
    );
    return graph === 'replaced';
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
