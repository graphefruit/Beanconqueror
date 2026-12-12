import { inject, Service, signal } from '@angular/core';

import { ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  archiveOutline,
  arrowUndoOutline,
  gitBranchOutline,
  gitMergeOutline,
  listOutline,
  pencilOutline,
  reorderThreeOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';

import {
  ActionSheetComponent,
  sheetGroupsOf,
} from '../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../components/ui/delete-sheet/delete-sheet.component';
import MILL_TRACKING from '../../data/tracking/millTracking';
import { MILL_ACTION } from '../../enums/mills/millActions';
import { IMill, IMillBurr } from '../../interfaces/mill/iMill';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIToast } from '../../services/uiToast';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { countKey } from '../../stores/core/count-key';
import { numberText } from '../../stores/core/number-text';
import { DeepReadonly } from '../../stores/core/read-only';
import { DeleteChoice } from '../../stores/delete-flow';
import { burrUses } from '../../stores/mills/burr-rules';
import { mergedInto, splitCandidates } from '../../stores/mills/merge-rules';
import { millMenu } from '../../stores/mills/mill-action-rules';
import {
  MillActionRunner,
  MillRef,
} from '../../stores/mills/mill-action-runner';
import { millLists } from '../../stores/mills/mill-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { openChoice } from '../settings/group/open-choice';
import { MillMergeComponent } from './mill-merge/mill-merge.component';

/**
 * The menu "…" of a grinder, of its card and of its detail: shows the
 * entries of `millMenu` in the sheet "More actions" and carries out the one
 * picked.
 */
@Service()
export class MillMenu {
  private readonly usage = inject(BrewUsageStore);
  private readonly runner = inject(MillActionRunner);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);
  private readonly millStore = inject(MillStore);
  private readonly toast = inject(UIToast);
  private readonly alert = inject(UIAlert);
  private readonly chooseBurrs = openChoice();

  public constructor() {
    // The icons of the sheet (mill-action-rules).
    addIcons({
      archiveOutline,
      arrowUndoOutline,
      gitBranchOutline,
      gitMergeOutline,
      listOutline,
      pencilOutline,
      reorderThreeOutline,
      trashOutline,
    });
  }

  /** Whether grinders can be merged: two current ones are there. */
  public canMerge(): boolean {
    const hidden = this.runner.hidden();
    return (
      millLists(
        this.millStore
          .entries()
          .filter((mill) => !hidden.has(mill.config.uuid)),
      ).open.length >= 2
    );
  }

  /**
   * The wizard "Merge grinders", with `target` as main grinder. Resolves
   * the main grinder once merged; a toast names the way back.
   */
  private async merge(target: string): Promise<string | undefined> {
    const merged = await MillMergeComponent.open(
      this.modalController,
      this.tabletLayout.tablet(),
      target,
    );
    const mill = this.millStore
      .entries()
      .find((entry) => entry.config.uuid === merged);
    if (mill) {
      const burrs = mill.burrs?.filter((burr) => !burr.archived).length ?? 0;
      const text = countKey(
        'MILL_MERGE_DONE',
        burrs,
        this.translate.getCurrentLang() ?? 'en',
      );
      void this.toast.showInfoToast(
        this.translate.instant(text.key, {
          name: mill.name,
          count: burrs,
        }) as string,
        false,
      );
    }
    return merged;
  }

  /**
   * Shows the sheet "More actions" of `mill`; the role of the entry picked.
   * `inDetail`: opened where the details show already.
   */
  public async pick(
    mill: DeepReadonly<IMill>,
    inDetail = false,
  ): Promise<string | undefined> {
    this.uiAnalytics.trackEvent(
      MILL_TRACKING.TITLE,
      MILL_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const brews = this.usage.byMill().get(mill.config.uuid)?.brews ?? 0;
    const language = this.translate.getCurrentLang() ?? 'en';
    const mills = this.millStore.entries();
    const merged =
      mill.finished === true && !!mergedInto(mills, mill.config.uuid);
    const groups = millMenu(mill, {
      brews,
      merge: this.canMerge(),
      merged,
      split: this.splitFrom(mill, mills).candidates.length > 0,
      inDetail,
    });
    return ActionSheetComponent.pick(this.modalController, {
      id: 'mill-actions',
      title: mill.name,
      groups: signal(
        sheetGroupsOf(groups, (count) =>
          numberText(count, language, { max: 0 }),
        ),
      ),
      tablet: this.tabletLayout.tablet(),
    });
  }

  /**
   * Carries out `role`. `gone` is called once the grinder has left the list
   * it was in: archived, restored, brought back by splitting, or hidden while
   * deleting it can be undone. `merged` gets the main grinder of a merge.
   */
  public async run(
    mill: DeepReadonly<IMill>,
    role: string | undefined,
    gone: () => void,
    merged: (uuid: string) => void = () => undefined,
  ): Promise<void> {
    const ref: MillRef = { uuid: mill.config.uuid, name: mill.name };
    switch (role as MILL_ACTION | undefined) {
      case MILL_ACTION.SHOW_BREWS:
        await this.uiBrewHelper.showAssociatedBrews(ref.uuid, 'mill');
        break;
      case MILL_ACTION.ARCHIVE:
        if (await this.runner.archive(ref)) {
          gone();
        }
        break;
      case MILL_ACTION.UNARCHIVE:
        if (await this.runner.unarchive(ref)) {
          gone();
        }
        break;
      case MILL_ACTION.MERGE: {
        const target = await this.merge(ref.uuid);
        if (target) {
          merged(target);
        }
        break;
      }
      case MILL_ACTION.SPLIT:
        if ((await this.split(mill)) && mill.finished) {
          gone();
        }
        break;
      case MILL_ACTION.DELETE: {
        // The card is hidden as soon as Undo is offered, and the focus moves
        // on then, not once the deletion is done.
        const result = await this.runner.delete(
          ref,
          (count) => this.askDelete(count, mill.finished),
          gone,
        );
        if (result === 'archived') {
          gone();
        }
        break;
      }
      default:
        break;
    }
  }

  /**
   * Splits burrs off: from an archived grinder that was merged, its own
   * burrs at the grinder it went to; else burrs of `mill`, chosen when there
   * are several. Asks first, saying where the brews go.
   */
  private async split(mill: DeepReadonly<IMill>): Promise<boolean> {
    const mills = this.millStore.entries();
    const { into, candidates } = this.splitFrom(mill, mills);
    if (!into || candidates.length === 0) {
      return false;
    }
    const uses = burrUses(
      this.usage.storedBrewsOf('mill', into.config.uuid),
      into,
    );
    const brewsOf = (uuid: string) => uses.get(uuid)?.brews ?? 0;
    const back = (uuid: string) =>
      mills.find((one) => one.config.uuid === uuid);
    const options = candidates.map((burr) => ({
      value: burr.config.uuid,
      label: burr.name,
      hint: this.splitHint(
        burr.name,
        brewsOf(burr.config.uuid),
        back(burr.config.uuid)?.name,
      ),
    }));
    const uuid =
      options.length > 1
        ? await this.chooseBurrs(
            this.t('MILL_SPLIT_CHOOSE'),
            options,
            undefined,
          )
        : options[0]?.value;
    const burr = candidates.find((one) => one.config.uuid === uuid);
    if (!burr) {
      return false;
    }
    const answer = await this.askSplit(
      burr.name,
      brewsOf(burr.config.uuid),
      into.name,
      back(burr.config.uuid)?.name,
    );
    return (
      answer && (await this.runner.split(into.config.uuid, burr.config.uuid))
    );
  }

  /**
   * The grinder burrs are split off from `mill` and the burrs that may go:
   * of an archived grinder that was merged only its own, and only while the
   * grinder it went to keeps current burrs (`splitCandidates`).
   */
  private splitFrom(
    mill: DeepReadonly<IMill>,
    mills: readonly DeepReadonly<IMill>[],
  ): {
    readonly into: DeepReadonly<IMill> | undefined;
    readonly candidates: readonly DeepReadonly<IMillBurr>[];
  } {
    const into = mill.finished ? mergedInto(mills, mill.config.uuid) : mill;
    const candidates = into
      ? splitCandidates(into, mills).filter(
          (burr) => !mill.finished || burr.config.uuid === mill.config.uuid,
        )
      : [];
    return { into, candidates };
  }

  /** Says where the brews of the burrs go and asks to back up and split. */
  private async askSplit(
    burr: string,
    brews: number,
    target: string,
    back?: string,
  ): Promise<boolean> {
    const text = countKey(
      back ? 'MILL_SPLIT_TEXT_BACK' : 'MILL_SPLIT_TEXT_NEW',
      brews,
      this.translate.getCurrentLang() ?? 'en',
    );
    const answer = await this.alert.showConfirmWithYesNoTranslation(
      text.key,
      'MILL_SPLIT',
      'MILL_SPLIT_GO',
      'CANCEL',
      true,
      { count: brews, burr, name: back ?? burr, target },
    );
    return answer === 'YES';
  }

  /** "12 brews · back to …" or "… · becomes the new grinder …". */
  private splitHint(name: string, brews: number, back?: string): string {
    const count = countKey(
      'MILL_CARD_SAY_BREWS',
      brews,
      this.translate.getCurrentLang() ?? 'en',
    );
    return [
      this.t(count.key, count.params),
      back
        ? this.t('MILL_SPLIT_BACK_HINT', { name: back })
        : this.t('MILL_SPLIT_NEW_HINT', { name }),
    ].join(' · ');
  }

  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params) as string;
  }

  private askDelete(brews: number, archived: boolean): Promise<DeleteChoice> {
    return DeleteSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
      { brews, deletePlural: 'MILL_DELETE_SHEET_DELETE', archived },
    );
  }
}
