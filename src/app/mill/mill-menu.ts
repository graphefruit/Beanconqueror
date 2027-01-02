import { inject, Service, signal } from '@angular/core';

import { ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  archiveOutline,
  arrowUndoOutline,
  bluetoothOutline,
  createOutline,
  gitBranchOutline,
  gitMergeOutline,
  listOutline,
  reorderThreeOutline,
  settingsOutline,
  swapHorizontalOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';

import {
  ActionSheetComponent,
  sheetGroupsOf,
} from '../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../components/ui/delete-sheet/delete-sheet.component';
import { QuestionSheetComponent } from '../../components/ui/question-sheet/question-sheet.component';
import MILL_TRACKING from '../../data/tracking/millTracking';
import { MILL_ACTION } from '../../enums/mills/millActions';
import { IMill } from '../../interfaces/mill/iMill';
import { GrinderStandings } from '../../services/grinder-standings';
import { appText } from '../../services/i18n/app-language';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIToast } from '../../services/uiToast';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { canMerge, isArchived } from '../../stores/core/archive-rules';
import { countKey } from '../../stores/core/count-key';
import { numberText } from '../../stores/core/number-text';
import { pluralKey } from '../../stores/core/plural-key';
import { DeepReadonly } from '../../stores/core/read-only';
import { DeleteChoice } from '../../stores/delete-flow';
import { EquipmentRef } from '../../stores/equipment-action-runner';
import {
  activeBurrs,
  burrText,
  burrUses,
  installedBurr,
  showsBurrChoice,
} from '../../stores/mills/burr-rules';
import { mergedInto, splitSource } from '../../stores/mills/merge-rules';
import { millMenu } from '../../stores/mills/mill-action-rules';
import { MillActionRunner } from '../../stores/mills/mill-action-runner';
import { millLists } from '../../stores/mills/mill-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { runCommonAction } from '../equipment/common-action';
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
  private readonly t = appText();
  private readonly millStore = inject(MillStore);
  private readonly grinders = inject(GrinderStandings);
  private readonly toast = inject(UIToast);
  private readonly chooseBurrs = openChoice();

  public constructor() {
    // The icons of the sheet (mill-action-rules).
    addIcons({
      archiveOutline,
      arrowUndoOutline,
      bluetoothOutline,
      gitBranchOutline,
      gitMergeOutline,
      listOutline,
      createOutline,
      reorderThreeOutline,
      settingsOutline,
      swapHorizontalOutline,
      trashOutline,
    });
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
    const merged = isArchived(mill) && !!mergedInto(mills, mill.config.uuid);
    const groups = millMenu(mill, {
      brews,
      changeBurrs: showsBurrChoice(mill),
      merge: canMerge(mills, this.runner.hidden(), millLists),
      merged,
      split: splitSource(mill, mills).candidates.length > 0,
      grinder: this.grinders.offerOf(mill).menu,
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
    const ref: EquipmentRef = { uuid: mill.config.uuid, name: mill.name };
    const common = await runCommonAction(this.runner, ref, role, {
      showBrews: () => this.uiBrewHelper.showAssociatedBrews(ref.uuid, 'mill'),
      askDelete: (count) => this.askDelete(count, isArchived(mill)),
      gone,
    });
    if (common) {
      return;
    }
    switch (role as MILL_ACTION | undefined) {
      case MILL_ACTION.MERGE: {
        const target = await this.merge(ref.uuid);
        if (target) {
          merged(target);
        }
        break;
      }
      case MILL_ACTION.CHANGE_BURRS:
        await this.changeBurrs(mill);
        break;
      case MILL_ACTION.SPLIT:
        if ((await this.split(mill)) && isArchived(mill)) {
          gone();
        }
        break;
      default:
        break;
    }
  }

  /** Asks which burrs are in the grinder now; choosing the same is nothing. */
  public async changeBurrs(mill: DeepReadonly<IMill>): Promise<void> {
    const installed = installedBurr(mill)?.config.uuid;
    const options = activeBurrs(mill).map((burr) => ({
      value: burr.config.uuid,
      label: burrText(burr, (key) => this.t(key)),
    }));
    const chosen = await this.chooseBurrs(
      this.t('MILL_BURR_CHANGE'),
      options,
      installed,
    );
    const burr = options.find((option) => option.value === chosen);
    if (burr && installed && burr.value !== installed) {
      await this.runner.installBurr(
        mill.config.uuid,
        { uuid: burr.value, name: burr.label },
        installed,
      );
    }
  }

  /**
   * Splits burrs off: from an archived grinder that was merged, its own
   * burrs at the grinder it went to; else burrs of `mill`, chosen when there
   * are several. Asks first, saying where the brews go.
   */
  private async split(mill: DeepReadonly<IMill>): Promise<boolean> {
    const mills = this.millStore.entries();
    const { into, candidates } = splitSource(mill, mills);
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

  /** Says where the brews of the burrs go and asks to back up and split. */
  private async askSplit(
    burr: string,
    brews: number,
    target: string,
    back?: string,
  ): Promise<boolean> {
    const prefix = back ? 'MILL_SPLIT_TEXT_BACK' : 'MILL_SPLIT_TEXT_NEW';
    const key =
      brews === 0
        ? `${prefix}_NO_BREWS`
        : pluralKey(prefix, brews, this.translate.getCurrentLang() ?? 'en');
    const answer = await QuestionSheetComponent.ask(
      this.modalController,
      {
        title: this.t('MILL_SPLIT'),
        text: this.t(key, {
          count: brews,
          burr,
          name: back ?? burr,
          target,
        }),
        answers: [
          { answer: 'cancel', text: this.t('CANCEL') },
          { answer: 'split', text: this.t('MILL_SPLIT_GO'), isMain: true },
        ],
      },
      { tablet: this.tabletLayout.tablet() },
    );
    return answer === 'split';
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

  private askDelete(brews: number, archived: boolean): Promise<DeleteChoice> {
    return DeleteSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
      { brews, deletePlural: 'MILL_DELETE_SHEET_DELETE', archived },
    );
  }
}
