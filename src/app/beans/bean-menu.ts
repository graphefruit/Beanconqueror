import { computed, inject, Service, signal } from '@angular/core';

import { ActionSheetController, ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  archiveOutline,
  arrowUndoOutline,
  copyOutline,
  createOutline,
  heart,
  heartOutline,
  imageOutline,
  imagesOutline,
  listOutline,
  qrCodeOutline,
  refreshOutline,
  reorderThreeOutline,
  repeatOutline,
  trashOutline,
  unlinkOutline,
} from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { Bean } from '../../classes/bean/bean';
import { Brew } from '../../classes/brew/brew';
import { storedOrReported } from '../../classes/storedOrReported';
import { BeanShareComponent } from '../../components/bean-share/bean-share.component';
import {
  ActionSheetComponent,
  SHEET_BACK,
  sheetGroupsOf,
} from '../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../components/ui/delete-sheet/delete-sheet.component';
import { addShareIcon } from '../../components/ui/share-icon';
import BEAN_TRACKING from '../../data/tracking/beanTracking';
import QR_TRACKING from '../../data/tracking/qrTracking';
import { BEAN_ACTION } from '../../enums/beans/beanAction';
import { IBean } from '../../interfaces/bean/iBean';
import { BeanMapper } from '../../mapper/bean/beanMapper';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { ServerCommunicationService } from '../../services/serverCommunication/server-communication.service';
import { ShareService } from '../../services/shareService/share-service.service';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBeanHelper } from '../../services/uiBeanHelper';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIHelper } from '../../services/uiHelper';
import { UIImage } from '../../services/uiImage';
import { UIToast } from '../../services/uiToast';
import {
  beanMenu,
  BeanRole,
  beanShareMenu,
  packsMenu,
  pickRepeatBrew,
  ShowBean,
} from '../../stores/beans/bean-action-rules';
import { BeanCommands } from '../../stores/beans/bean-commands';
import { freezeRest, spelledId } from '../../stores/beans/bean-freeze-rules';
import { gramsText } from '../../stores/beans/bean-page-rules';
import { isFrozen } from '../../stores/beans/bean-rules';
import { BeanUsageStore, NO_USAGE } from '../../stores/beans/bean-usage.store';
import { BeanStore, toLegacyBean } from '../../stores/beans/bean.store';
import { PackGroupStore } from '../../stores/beans/pack-group.store';
import { PackJoinStore } from '../../stores/beans/pack-join.store';
import { AppClock } from '../../stores/core/app-clock';
import { numberText } from '../../stores/core/number-text';
import { DeepReadonly } from '../../stores/core/read-only';
import {
  dateFormatsOf,
  dayText,
  settingsDay,
} from '../../stores/core/value-text';
import { DeleteCommands } from '../../stores/delete-commands';
import { deleteAgreed, DeleteChoice } from '../../stores/delete-flow';
import { deleteBeanSheet } from '../../stores/delete-rules';
import { portionNumbers } from '../../stores/roasts/roast-rules';
import { ChangeBackup } from '../../stores/settings/change-backup';
import { SettingsStore } from '../../stores/settings/settings.store';
import { BeanArchiveFlow } from './bean-archive/bean-archive-flow';
import { packName } from './bean-card/pack-card-texts';
import { BeanFreezeFlow } from './bean-freeze/bean-freeze-flow';
import { BeanThawFlow } from './bean-freeze/bean-thaw-flow';
import { BeanJoinFlow } from './bean-join/bean-join-flow';
import { BeanPackFlow } from './bean-pack-flow';
import { BeanRebuyFlow } from './bean-rebuy/bean-rebuy-flow';

type BeanEntry = DeepReadonly<IBean>;

/** The name of the sheet or the line below it, as shown and as said. */
interface SheetLine {
  readonly shown: string;
  readonly said: string;
}

/**
 * The sheet "More actions" of a bean, of "…" on its card and of a
 * long press on it: the entries of `beanMenu`, and the one picked carried
 * out. Legacy dialogs get a copy of the stored bean taken when the action
 * starts, which they may change.
 */
@Service()
export class BeanMenu {
  private readonly beanStore = inject(BeanStore);
  private readonly usageStore = inject(BeanUsageStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiImage = inject(UIImage);
  private readonly uiHelper = inject(UIHelper);
  private readonly shareService = inject(ShareService);
  private readonly server = inject(ServerCommunicationService);
  private readonly beanCommands = inject(BeanCommands);
  private readonly freezeFlow = inject(BeanFreezeFlow);
  private readonly archiveFlow = inject(BeanArchiveFlow);
  private readonly thawFlow = inject(BeanThawFlow);
  private readonly rebuyFlow = inject(BeanRebuyFlow);
  private readonly packFlow = inject(BeanPackFlow);
  private readonly joinFlow = inject(BeanJoinFlow);
  private readonly packGroups = inject(PackGroupStore);
  private readonly packJoin = inject(PackJoinStore);
  private readonly deleteCommands = inject(DeleteCommands);
  private readonly backup = inject(ChangeBackup);
  private readonly modalController = inject(ModalController);
  private readonly actionSheetCtrl = inject(ActionSheetController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);
  private readonly language = appLanguage();
  private readonly today = inject(AppClock).today;
  private readonly t = appText();

  public constructor() {
    // The icons of the sheet (bean-action-rules).
    addShareIcon();
    addIcons({
      archiveOutline,
      arrowUndoOutline,
      copyOutline,
      heart,
      heartOutline,
      imageOutline,
      imagesOutline,
      listOutline,
      createOutline,
      qrCodeOutline,
      refreshOutline,
      reorderThreeOutline,
      repeatOutline,
      trashOutline,
      unlinkOutline,
    });
  }

  /**
   * Shows the sheet of `bean`, named with its roast day; the role of the
   * entry picked. `portion`: opened for a portion of a bag; `pack`: opened
   * from the row of one of several bags. The name of the bag or of a thawed
   * portion then leads, as that of the bean is the same for all of them; `inDetail`: opened in the details, which edit in their head. "Share …" leads to the
   * ways to share, a level of its own whose "Back" returns to the sheet.
   */
  public async pick(
    bean: BeanEntry,
    options: { portion?: boolean; pack?: boolean; inDetail?: boolean } = {},
  ): Promise<BeanRole | undefined> {
    for (;;) {
      const role = await this.pickEntry(bean, options);
      if (role !== 'SHARE_CHOICE') {
        return role;
      }
      const way = await this.pickShare(this.stored(bean));
      if (way !== SHEET_BACK) {
        return way;
      }
    }
  }

  private async pickEntry(
    bean: BeanEntry,
    { portion = false, pack = false, inDetail = false },
  ): Promise<BeanRole | undefined> {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const shown = this.stored(bean);
    const uuid = shown.config.uuid;
    const brews = (this.usageStore.usage().get(uuid) ?? NO_USAGE).brews;
    const context = {
      freezeEnabled: this.settings().freeze_coffee_beans === true,
      hasActiveBrews: this.hasActiveBrews(uuid),
      brews,
      portion,
      packed: this.packGroups.groupOf().has(uuid),
      // One of several goes with them, whose page has a way of its own.
      joinable:
        this.packGroups.keyOf(uuid) === undefined &&
        this.packJoin.canJoin(uuid),
      inDetail,
    };
    const favourite = this.packGroups.isFavourite(shown);
    const language = this.language();
    const groups = computed(() =>
      sheetGroupsOf(beanMenu({ ...shown, favourite }, context), (count) =>
        numberText(count, language, { max: 0 }),
      ),
    );
    const ownTitle =
      (portion ? this.thawedTitle(shown) : undefined) ??
      (pack ? this.packTitle(shown) : undefined);
    const line = ownTitle
      ? { shown: shown.name, said: shown.name }
      : isFrozen(shown)
        ? this.frozenLine(shown, portion)
        : this.roastLine(shown);
    return (await ActionSheetComponent.pick(this.modalController, {
      id: 'bean-actions',
      title: ownTitle?.shown ?? shown.name,
      ...(ownTitle ? { titleSaid: ownTitle.said } : {}),
      ...(line ? { subtitle: [line.shown], subtitleSaid: line.said } : {}),
      groups,
      tablet: this.tabletLayout.tablet(),
    })) as BeanRole | undefined;
  }

  /** Shows the sheet of the card or the page of several bags, the `bean` the first of them. */
  public async pickPacks(
    bean: BeanEntry,
    context: Parameters<typeof packsMenu>[0] = {},
  ): Promise<BeanRole | undefined> {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    return (await ActionSheetComponent.pick(this.modalController, {
      id: 'bean-actions',
      title: this.stored(bean).name,
      groups: signal(
        sheetGroupsOf(
          packsMenu({
            ...context,
            joinable: this.packJoin.canJoin(bean.config.uuid),
          }),
          String,
        ),
      ),
      tablet: this.tabletLayout.tablet(),
    })) as BeanRole | undefined;
  }

  /**
   * Carries out `role` on the stored state of `bean`. `gone` is called once
   * the bean may have left the list it was in: archived, taken back, thawed
   * or deleted; `show` with the bean the list is to show next, once frozen,
   * or bought again, which returns how to show it where the list hides it; `undone` once a
   * change to the bags of one coffee was taken back.
   */
  public async run(
    bean: BeanEntry,
    role: BeanRole | undefined,
    gone: () => void = () => undefined,
    show: ShowBean = () => undefined,
    undone: () => void = () => undefined,
  ): Promise<void> {
    const action = role === undefined ? undefined : this.actions[role];
    await action?.(toLegacyBean(this.stored(bean)), gone, show, undone);
  }

  private readonly actions: Partial<
    Record<
      BeanRole,
      (
        bean: Bean,
        gone: () => void,
        show: ShowBean,
        undone: () => void,
      ) => Promise<void>
    >
  > = {
    BREW: (bean) => this.uiBrewHelper.addBrewWithPresetBean(bean),
    [BEAN_ACTION.DETAIL]: (bean, _gone, show, undone) =>
      this.uiBeanHelper.detailBean(bean, show, undone),
    PACKS: (bean, _gone, show, undone) => {
      const key = this.packGroups.keyOf(bean.config.uuid);
      return key
        ? this.uiBeanHelper.showPacks(key, this, { show, undone })
        : Promise.resolve();
    },
    [BEAN_ACTION.REPEAT]: async (bean, _gone, show, undone) => {
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.REPEAT,
      );
      await this.rebuyFlow.rebuy(
        this.stored(bean),
        this.uiBeanHelper,
        (uuid) => show(uuid, true),
        undone,
      );
    },
    [BEAN_ACTION.EDIT]: (bean) => this.uiBeanHelper.editBean(bean),
    [BEAN_ACTION.DELETE]: (bean, gone) => this.delete(bean, gone),
    [BEAN_ACTION.BEANS_CONSUMED]: (bean, gone, _show, undone) =>
      this.archive(bean, gone, undone),
    [BEAN_ACTION.PHOTO_GALLERY]: async (bean) => {
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.PHOTO_VIEW,
      );
      await this.uiImage.viewPhotos(bean);
    },
    [BEAN_ACTION.CUPPING]: (bean) => this.uiBeanHelper.cupBean(bean),
    [BEAN_ACTION.TOGGLE_FAVOURITE]: (bean) => this.toggleFavourite(bean),
    [BEAN_ACTION.SHARE]: (bean) => this.shareService.shareBean(bean),
    [BEAN_ACTION.SHARE_IMAGE]: (bean) => this.shareImage(bean),
    [BEAN_ACTION.REFRESH_DATA_FROM_QR_CODE]: (bean) =>
      this.refreshFromQrCode(bean),
    [BEAN_ACTION.SHOW_BREWS]: (bean) =>
      this.uiBrewHelper.showAssociatedBrews(bean.config.uuid, 'bean'),
    [BEAN_ACTION.REPEAT_LAST_OR_BEST_BREW]: (bean) =>
      this.repeatLastOrBestBrew(bean.config.uuid),
    [BEAN_ACTION.UNARCHIVE]: async (bean, gone, _show, undone) => {
      if (await this.archiveFlow.unarchive(bean, undone)) {
        gone();
      }
    },
    [BEAN_ACTION.FREEZE]: async (bean, _gone, show) => {
      await this.freezeFlow.freeze(this.stored(bean), show);
    },
    [BEAN_ACTION.UNFREEZE]: async (bean, _gone, show) => {
      const thawed = await this.thawFlow.thaw(this.stored(bean));
      if (thawed) {
        show(thawed);
      }
    },
    [BEAN_ACTION.GENERATE_INTERNAL_SHARE_CODE]: (bean) =>
      this.uiBeanHelper.generateQRCode(bean),
    [BEAN_ACTION.COPY_FROZEN_ID]: async (bean) => {
      await this.uiHelper.copyToClipboard(bean.frozenId);
    },
    JOIN: (bean, _gone, show, undone) =>
      this.joinFlow.joinByHand(bean.config.uuid, show, undone),
    TAKE_OUT: (bean, _gone, show, undone) =>
      this.packFlow.takeOut(bean.config.uuid, show, undone),
    PACK_BREWS: (bean) =>
      this.uiBrewHelper.showAssociatedBrews(
        this.packGroups.together(bean).map(({ config }) => config.uuid),
        'bean',
      ),
    SEPARATE: (bean, _gone, show, undone) =>
      this.packFlow.separate(bean.config.uuid, show, undone),
  };

  /**
   * "Portion 1 · A3F9K2" of a thawed portion: name and roast day are those of
   * the other portions of its bag as well.
   */
  private thawedTitle(bean: BeanEntry): SheetLine | undefined {
    const number = isFrozen(bean) ? undefined : this.portionNumber(bean);
    if (number === undefined) {
      return undefined;
    }
    const name = this.t('BEAN_CARD_PORTION', { number });
    const id = bean.frozenId;
    return id
      ? {
          shown: `${name} · ${id}`,
          said: this.t('BEAN_SHEET_THAWED_PORTION_SCREEN_READER', {
            portionNumber: number,
            spelledFrozenId: spelledId(id),
          }),
        }
      : { shown: name, said: name };
  }

  private portionNumber(bean: BeanEntry): number | undefined {
    return portionNumbers(this.beanStore.entries()).get(bean.config.uuid);
  }

  /** "Geröstet 12. Dez.", as the row of the bag is named. */
  private packTitle(bean: BeanEntry): SheetLine {
    const day = (at: number) =>
      dayText(at, dateFormatsOf(this.t), moment(this.today()));
    const { shown, spoken } = packName(bean, { t: this.t, day });
    return { shown, said: spoken };
  }

  private roastLine(bean: BeanEntry): SheetLine | undefined {
    const day = settingsDay(bean.roastingDate, this.settings().date_format);
    const line = day
      ? (this.translate.instant('BEAN_SHEET_ROASTED', { date: day }) as string)
      : undefined;
    return line ? { shown: line, said: line } : undefined;
  }

  /**
   * A portion of a bag by its number and grams, "Portion 2 · 60 g"; a bean
   * frozen whole by its frozen id, said spelled, or since when it is frozen.
   */
  private frozenLine(bean: BeanEntry, portion: boolean): SheetLine {
    const t = (key: string, params?: object) =>
      this.translate.instant(key, params) as string;
    const uuid = bean.config.uuid;
    const number = portion ? this.portionNumber(bean) : undefined;
    if (number) {
      const brewed = (this.usageStore.usage().get(uuid) ?? NO_USAGE).grams;
      const line = [
        t('BEAN_CARD_PORTION', { number }),
        gramsText(freezeRest(bean.weight, brewed), this.language()),
      ].join(' · ');
      return { shown: line, said: line };
    }
    const frozen = t('FROZEN_BEANS');
    const id = bean.frozenId;
    if (id) {
      return {
        shown: `${frozen} · ${id}`,
        said: `${frozen}, ${t('BEAN_DATA_FROZEN_ID')} ${spelledId(id)}`,
      };
    }
    const day = settingsDay(bean.frozenDate, this.settings().date_format);
    const line = day
      ? `${frozen} · ${t('BEAN_CARD_FROZEN_SINCE', { date: day })}`
      : frozen;
    return { shown: line, said: line };
  }

  /** "Share …": the ways to share the bean in a sheet of their own. */
  private async pickShare(
    bean: BeanEntry,
  ): Promise<BeanRole | typeof SHEET_BACK | undefined> {
    return (await ActionSheetComponent.pick(this.modalController, {
      id: 'bean-share',
      title: this.translate.instant('SHARE') as string,
      subtitle: [bean.name],
      subtitleSaid: bean.name,
      groups: signal(sheetGroupsOf([beanShareMenu(bean)], String)),
      tablet: this.tabletLayout.tablet(),
      back: true,
    })) as BeanRole | typeof SHEET_BACK | undefined;
  }

  private async shareImage(bean: Bean): Promise<void> {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.SHARE_IMAGE,
    );
    await BeanShareComponent.open(
      this.modalController,
      this.stored(bean),
      this.usageStore.usage().get(bean.config.uuid) ?? NO_USAGE,
      this.tabletLayout.tablet(),
    );
  }

  /** The stored state of the bean with the uuid of `bean`, else `bean`. */
  private stored(bean: BeanEntry): BeanEntry {
    return this.beanStore.byUuid().get(bean.config.uuid) ?? bean;
  }

  /**
   * The brews of the bean that can be repeated. Throws on a brew whose bean,
   * grinder or preparation is gone.
   */
  private activeBrews(uuid: string): Brew[] {
    return this.uiBeanHelper
      .getAllBrewsForThisBean(uuid)
      .filter(
        (brew) =>
          brew.getBean().finished === false &&
          brew.getMill().finished === false &&
          brew.getPreparation().finished === false,
      );
  }

  private hasActiveBrews(uuid: string): boolean {
    try {
      return this.activeBrews(uuid).length > 0;
    } catch {
      return false;
    }
  }

  private async toggleFavourite(bean: Bean): Promise<void> {
    const favourite = !this.packGroups.isFavourite(bean);
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      favourite
        ? BEAN_TRACKING.ACTIONS.ADD_FAVOURITE
        : BEAN_TRACKING.ACTIONS.REMOVE_FAVOURITE,
    );
    if (
      await storedOrReported(this.uiAlert, () =>
        this.beanCommands.setFavourite(bean.config.uuid, favourite),
      )
    ) {
      void this.uiToast.showInfoToast(
        favourite
          ? 'TOAST_BEAN_FAVOURITE_ADDED'
          : 'TOAST_BEAN_FAVOURITE_REMOVED',
      );
    }
  }

  private async repeatLastOrBestBrew(uuid: string): Promise<void> {
    const choice = pickRepeatBrew(
      this.activeBrews(uuid),
      this.settings().best_brew,
    );
    if (!choice) {
      return;
    }
    const best = choice.best;
    if (!best) {
      await this.uiBrewHelper.repeatBrew(choice.latest);
      return;
    }
    const actionSheet = await this.actionSheetCtrl.create({
      header: this.translate.instant('CHOOSE'),
      buttons: [
        {
          text: this.translate.instant('REPEAT_LAST_BREW'),
          handler: async () => {
            await this.uiBrewHelper.repeatBrew(choice.latest);
          },
        },
        {
          text: this.translate.instant('REPEAT_BEST_BREW'),
          handler: async () => {
            await this.uiBrewHelper.repeatBrew(best);
          },
        },
      ],
    });
    await actionSheet.present();
  }

  private async refreshFromQrCode(bean: Bean): Promise<void> {
    const choice = await this.uiAlert.showConfirm(
      'QR.REFRESH_ROASTER_DATA_QUESTION',
      'CARE',
      true,
    );
    if (choice !== 'YES') {
      return;
    }
    await this.uiAlert.showLoadingSpinner('WAIT.BEAN');
    let failed = false;
    try {
      const loaded = await this.server.getBeanInformation(bean.qr_code);
      if (loaded.ok && loaded.bean.error === null) {
        const fromCode: Bean = await new BeanMapper().mapServerToClientBean(
          loaded.bean,
        );
        if (
          await this.beanCommands.refreshFromQrCode(bean.config.uuid, fromCode)
        ) {
          this.uiAnalytics.trackEvent(
            QR_TRACKING.TITLE,
            QR_TRACKING.ACTIONS.REFRESH_SUCCESSFULLY,
          );
          void this.uiToast.showInfoToast('QR.BEAN_SUCCESSFULLY_REFRESHED');
        } else {
          failed = true;
        }
      } else {
        failed = true;
      }
    } catch {
      failed = true;
    }
    await this.uiAlert.hideLoadingSpinner();
    if (failed) {
      await this.uiAlert.showMessage(
        'QR.SERVER.ERROR_OCCURED',
        'ERROR_OCCURED',
        undefined,
        true,
      );
    }
  }

  /**
   * Asks before deleting: a bean with brews in the delete sheet, which may
   * archive it instead and backs up all data first; one without by name.
   */
  private async delete(bean: Bean, gone: () => void): Promise<void> {
    const uuid = bean.config.uuid;
    const brews = this.deleteCommands.beanBrewCounts('bean', uuid);
    const withBrews = brews.deleted + brews.kept > 0;
    const choice = withBrews
      ? await this.askDelete(bean, brews)
      : (await this.uiAlert.showConfirm(
            'DELETE_NAMED_QUESTION',
            'SURE_QUESTION',
            true,
            { name: bean.name },
          )) === 'YES'
        ? 'delete'
        : undefined;
    if (choice === 'archive') {
      await this.archive(bean, gone);
      return;
    }
    if (choice !== 'delete') {
      return;
    }
    await deleteAgreed(
      { alert: this.uiAlert, toast: this.uiToast },
      {
        backup: withBrews ? () => this.backup.backupBeforeChange() : undefined,
        track: () =>
          this.uiAnalytics.trackEvent(
            BEAN_TRACKING.TITLE,
            BEAN_TRACKING.ACTIONS.DELETE,
          ),
        run: () => this.deleteCommands.deleteBean(uuid),
        toast: 'TOAST_BEAN_DELETED_SUCCESSFULLY',
        afterDeleted: () => {
          gone();
          return Promise.resolve();
        },
        spinner: 'PLEASE_WAIT_DO_NOT_CLOSE_APP',
      },
    );
  }

  private askDelete(
    bean: Bean,
    brews: { deleted: number; kept: number },
  ): Promise<DeleteChoice> {
    const { kept, ...sheet } = deleteBeanSheet(brews, this.settings().language);
    return DeleteSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
      {
        ...sheet,
        params: {
          name: bean.name,
          kept: kept
            ? ` ${this.translate.instant(kept.key, kept.params) as string}`
            : '',
        },
        archived: bean.finished !== false,
      },
    );
  }

  private async archive(
    bean: Bean,
    gone: () => void,
    undone?: () => void,
  ): Promise<void> {
    if (await this.archiveFlow.archive(bean, {}, undone)) {
      gone();
    }
  }
}
