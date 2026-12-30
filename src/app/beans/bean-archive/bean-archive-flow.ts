import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { ASKED_EMPTY_STORAGE_KEY } from '../../../classes/changeTracking/localStorageKeys';
import { storedOrReported } from '../../../classes/storedOrReported';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { IBean } from '../../../interfaces/bean/iBean';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UILog } from '../../../services/uiLog';
import { UIStorage } from '../../../services/uiStorage';
import { UIToast } from '../../../services/uiToast';
import {
  archiveAsks,
  ArchivedValues,
  AskedEmpty,
  askedEmptyAfter,
  askedEmptyOf,
  asksEmpty,
  brewRatingsOfBean,
} from '../../../stores/beans/bean-archive-rules';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import {
  beanRatingControl,
  suggestedBeanRating,
} from '../../../stores/beans/bean-sheet-rules';
import { BeanStore } from '../../../stores/beans/bean.store';
import { positiveDecimal } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BeanArchiveSheetComponent } from './bean-archive-sheet.component';

type BeanEntry = DeepReadonly<IBean>;

/** Why the bean goes to the archive, when not chosen in its menu. */
export interface ArchiveCause {
  /** The grams a brew left in its bag: the sheet always comes up and names them. */
  readonly left?: number;
  /** All of the bag went into frozen portions: the sheet says so. */
  readonly frozen?: boolean;
}

/**
 * Archiving a bean and taking it back, each with Undo in the message after
 * it. Archiving asks the rating and note the bean form shows in a sheet;
 * without either it archives at once.
 */
@Service()
export class BeanArchiveFlow {
  private readonly commands = inject(BeanCommands);
  private readonly settings = inject(SettingsStore).settings;
  private readonly brews = inject(UIBrewStorage);
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly alert = inject(UIAlert);
  private readonly toast = inject(UIToast);
  private readonly analytics = inject(UIAnalytics);
  private readonly log = inject(UILog);
  private readonly storage = inject(UIStorage);
  private readonly beans = inject(BeanStore);

  /** Resolves whether the bean went to the archive. */
  public async archive(
    bean: BeanEntry,
    cause: ArchiveCause = {},
  ): Promise<boolean> {
    this.analytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.ARCHIVE,
    );
    const uuid = bean.config.uuid;
    const before: ArchivedValues = {
      rating: positiveDecimal(bean.rating),
      note: bean.note ?? '',
    };
    const save = (values: ArchivedValues) =>
      this.stored(() =>
        this.commands.archive(uuid, values.rating, values.note),
      );
    const asks = archiveAsks(this.settings().bean_manage_parameters);
    let after: ArchivedValues | undefined = before;
    if (asks.rating || asks.note || cause.left !== undefined) {
      after = await this.ask(bean, before, asks, save, cause);
    } else if (!(await save(before))) {
      after = undefined;
    }
    if (!after) {
      return false;
    }
    const archived = after;
    void this.offerUndo('BEAN_ARCHIVED_UNDO', bean.name, () =>
      this.commands.undoArchive(uuid, before, archived),
    );
    return true;
  }

  /**
   * After a brew left `left` grams in the bag: the archive sheet, unless it
   * was asked at this weight of the bag before. However it is closed, it
   * does not come up by itself again until the weight changes.
   */
  public async archiveEmpty(bean: BeanEntry, left: number): Promise<boolean> {
    const uuid = bean.config.uuid;
    const weight = Number(bean.weight);
    let asked: AskedEmpty;
    try {
      asked = askedEmptyOf(await this.storage.get(ASKED_EMPTY_STORAGE_KEY));
    } catch (error) {
      this.log.error('Bean archive - asked empty beans not read', error);
      asked = {};
    }
    if (!asksEmpty(asked, uuid, weight)) {
      return false;
    }
    const archived = await this.archive(bean, { left });
    const inStock = (one: string) =>
      this.beans.byUuid().get(one)?.finished === false;
    try {
      await this.storage.set(
        ASKED_EMPTY_STORAGE_KEY,
        askedEmptyAfter(asked, uuid, archived ? undefined : weight, inStock),
      );
    } catch (error) {
      // At worst the sheet comes up once more after the next brew.
      this.log.error('Bean archive - asked empty beans not stored', error);
    }
    return archived;
  }

  /** Takes an archived bean back; resolves whether it is in stock again. */
  public async unarchive(bean: BeanEntry): Promise<boolean> {
    this.analytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.UNARCHIVE,
    );
    const uuid = bean.config.uuid;
    if (!(await this.stored(() => this.commands.unarchive(uuid)))) {
      return false;
    }
    void this.offerUndo('BEAN_UNARCHIVED_UNDO', bean.name, () =>
      this.commands.finish(uuid),
    );
    return true;
  }

  private ask(
    bean: BeanEntry,
    before: ArchivedValues,
    asks: ReturnType<typeof archiveAsks>,
    save: (values: ArchivedValues) => Promise<boolean>,
    cause: ArchiveCause,
  ): Promise<ArchivedValues | undefined> {
    const settings = this.settings();
    const ratings = brewRatingsOfBean(
      this.brews.getRawEntries(),
      bean.config.uuid,
    );
    // Only an unrated bean whose rating is asked gets a suggestion.
    const suggested = asks.rating
      ? suggestedBeanRating(before.rating, ratings, settings)
      : undefined;
    return BeanArchiveSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
      {
        name: bean.name,
        brews: ratings.length,
        rated:
          suggested === undefined
            ? 0
            : ratings.filter((rating) => rating > 0).length,
        asks,
        rating: beanRatingControl(
          suggested ?? before.rating,
          before.rating,
          Number(settings.bean_rating) || 5,
          Number(settings.bean_rating_steps) || 1,
        ),
        note: before.note,
        left: cause.left,
        frozen: cause.frozen === true,
        language: this.translate.getCurrentLang() ?? 'en',
        save,
      },
    );
  }

  /** Offers Undo; chosen, `undo` reverts the change and says so. */
  private async offerUndo(
    message: string,
    name: string,
    undo: () => Promise<boolean>,
  ): Promise<void> {
    if (
      (await this.toast.showUndoToast(message, { name })) &&
      (await this.stored(undo))
    ) {
      this.toast.announceUndone();
    }
  }

  /** A write that throws is reported like one that was turned down. */
  private stored(write: () => Promise<boolean>): Promise<boolean> {
    return storedOrReported(this.alert, async () => {
      try {
        return await write();
      } catch (error) {
        this.log.error('Bean archive - not stored', error);
        return false;
      }
    });
  }
}
