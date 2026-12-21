import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { storedOrReported } from '../../../classes/storedOrReported';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { IBean } from '../../../interfaces/bean/iBean';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import {
  archiveAsks,
  ArchivedValues,
  brewRatingsOfBean,
} from '../../../stores/beans/bean-archive-rules';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import {
  beanRatingControl,
  suggestedBeanRating,
} from '../../../stores/beans/bean-sheet-rules';
import { positiveDecimal } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BeanArchiveSheetComponent } from './bean-archive-sheet.component';

type BeanEntry = DeepReadonly<IBean>;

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

  /** Resolves whether the bean went to the archive. */
  public async archive(bean: BeanEntry): Promise<boolean> {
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
    if (asks.rating || asks.note) {
      after = await this.ask(bean, before, asks, save);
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
