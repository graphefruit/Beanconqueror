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
  ArchivedBean,
  ArchivedValues,
  AskedEmpty,
  askedEmptyAfter,
  askedEmptyOf,
  asksEmpty,
  brewRatingsOfBean,
  EmptiedBag,
} from '../../../stores/beans/bean-archive-rules';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import {
  beanRatingControl,
  beanRatingInHalves,
  suggestedBeanRating,
} from '../../../stores/beans/bean-sheet-rules';
import { BeanStore } from '../../../stores/beans/bean.store';
import { changedFields } from '../../../stores/core/changed-fields';
import { listText } from '../../../stores/core/list-text';
import { positiveDecimal } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  BeanArchiveSheetComponent,
  type BeanArchiveSheetProps,
} from './bean-archive-sheet.component';

type BeanEntry = DeepReadonly<IBean>;

/** Why the bean goes to the archive, when not chosen in its menu. */
export interface ArchiveCause {
  /** The grams a brew left in its bag: the sheet always comes up and names them. */
  readonly left?: number;
  /** All of the bag went into frozen portions: the sheet says so. */
  readonly frozen?: boolean;
}

/** A brew has emptied its bag: asked as its form does. */
type EmptiedCause = ArchiveCause &
  Pick<BeanArchiveSheetProps, 'keeps' | 'place'>;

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
    const archived = await this.askAndArchive(bean, cause);
    if (archived) {
      this.offerBack([archived]);
    }
    return archived !== undefined;
  }

  private async askAndArchive(
    bean: BeanEntry,
    cause: EmptiedCause,
  ): Promise<ArchivedBean | undefined> {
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
    let after: ArchivedValues | undefined;
    if (asks.rating || asks.note || cause.left !== undefined) {
      after = await this.ask(bean, before, { asks, save, ...cause });
    } else if (await save(before)) {
      after = before;
    }
    return after && { uuid, name: bean.name, before, after };
  }

  /**
   * After a brew: the archive sheet for each bag that it has emptied, one after
   * the other, unless it was asked at this weight of the bag before. However a
   * sheet is closed, the next one comes, and it does not come up by itself again
   * until the weight changes.
   * With `keeps`, as the form of a brew asks, each says which of them it is, and one
   * message at the end takes back all that were archived.
   */
  public async archiveEmptied(
    bags: readonly EmptiedBag<BeanEntry>[],
    keeps = false,
  ): Promise<boolean> {
    let asked = await this.readAsked();
    const toAsk = bags.filter(({ bean }) =>
      asksEmpty(asked, bean.config.uuid, Number(bean.weight)),
    );
    const archived: ArchivedBean[] = [];
    for (const [index, { bean, left }] of toAsk.entries()) {
      const isOneOfMore = keeps && toAsk.length > 1;
      const gone = await this.askAndArchive(bean, {
        left,
        keeps,
        ...(isOneOfMore && { place: { at: index + 1, of: toAsk.length } }),
      });
      asked = await this.noteAsked(asked, bean, gone !== undefined);
      if (gone && !keeps) {
        this.offerBack([gone]);
      } else if (gone) {
        archived.push(gone);
      }
    }
    if (archived.length > 0) {
      this.offerBack(archived);
    }
    return toAsk.length > 0;
  }

  private async readAsked(): Promise<AskedEmpty> {
    try {
      return askedEmptyOf(await this.storage.get(ASKED_EMPTY_STORAGE_KEY));
    } catch (error) {
      this.log.error('Bean archive - asked empty beans not read', error);
      return {};
    }
  }

  private async noteAsked(
    asked: AskedEmpty,
    { config, weight }: BeanEntry,
    isArchived: boolean,
  ): Promise<AskedEmpty> {
    const inStock = (uuid: string) =>
      this.beans.byUuid().get(uuid)?.finished === false;
    const at = isArchived ? undefined : Number(weight);
    const now = askedEmptyAfter(asked, config.uuid, at, inStock);
    try {
      await this.storage.set(ASKED_EMPTY_STORAGE_KEY, now);
    } catch (error) {
      // At worst the sheet comes up once more after the next brew.
      this.log.error('Bean archive - asked empty beans not stored', error);
    }
    return now;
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
    void this.offerUndo('BEAN_UNARCHIVED_UNDO', { name: bean.name }, () =>
      this.commands.finish(uuid),
    );
    return true;
  }

  /** Resolves what was stored with the archive mark, undefined for a bean that stays. */
  private async ask(
    bean: BeanEntry,
    before: ArchivedValues,
    {
      asks,
      ...asked
    }: Pick<BeanArchiveSheetProps, 'asks' | 'save'> & EmptiedCause,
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
    const ratingControl = asked.keeps ? beanRatingInHalves : beanRatingControl;
    let given: Partial<ArchivedValues> = {};
    const stored = await BeanArchiveSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
      {
        ...asked,
        name: bean.name,
        brews: ratings.length,
        rated:
          suggested === undefined
            ? 0
            : ratings.filter((rating) => rating > 0).length,
        asks,
        rating: ratingControl(
          suggested ?? before.rating,
          before.rating,
          Number(settings.bean_rating) || 5,
          Number(settings.bean_rating_steps) || 1,
        ),
        note: before.note,
        language: this.language(),
        given: (values) => (given = values),
      },
    );
    if (!stored && asked.keeps) {
      await this.keepGiven(bean.config.uuid, before, given);
    }
    return stored;
  }

  /** Whoever keeps the bean, or wipes the sheet away, has rated it all the same. */
  private async keepGiven(
    uuid: string,
    before: ArchivedValues,
    given: Partial<ArchivedValues>,
  ): Promise<void> {
    const changed = changedFields(before, { ...before, ...given });
    if (Object.keys(changed).length > 0) {
      await this.stored(() => this.commands.saveEdit(uuid, changed));
    }
  }

  private language(): string {
    return this.translate.getCurrentLang() ?? 'en';
  }

  /** Offers to take back all of these at once. */
  private offerBack(archived: readonly ArchivedBean[]): void {
    const undo = () => this.commands.undoArchive(archived);
    if (archived.length === 1) {
      const [{ name }] = archived;
      void this.offerUndo('BEAN_ARCHIVED_UNDO', { name }, undo);
      return;
    }
    const names = archived.map(
      ({ name }) =>
        this.translate.instant('EMPTY_BAG.NAME', { name }) as string,
    );
    void this.offerUndo(
      'EMPTY_BAG.ARCHIVED',
      { names: listText(names, this.language()) },
      undo,
    );
  }

  /** Offers Undo; chosen, `undo` reverts the change and says so. */
  private async offerUndo(
    message: string,
    names: Record<string, string>,
    undo: () => Promise<boolean>,
  ): Promise<void> {
    if (
      (await this.toast.showUndoToast(message, names)) &&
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
