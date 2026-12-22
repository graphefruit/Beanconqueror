import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { openSheet } from '../../../components/ui/sheet/open-sheet';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { IBean } from '../../../interfaces/bean/iBean';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import {
  BeanFreezeCommands,
  Thawed,
} from '../../../stores/beans/bean-freeze-commands';
import { amount, freezeRest } from '../../../stores/beans/bean-freeze-rules';
import { gramsText } from '../../../stores/beans/bean-page-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { BeanStore, toLegacyBean } from '../../../stores/beans/bean.store';
import { AppClock } from '../../../stores/core/app-clock';
import { DeepReadonly } from '../../../stores/core/read-only';
import { BeanPhotoCopies } from './bean-photo-copies';
import {
  BeanThawSheetComponent,
  ThawAnswer,
  THAWED_ROLE,
} from './bean-thaw-sheet.component';

/**
 * "Thaw" of a frozen bean: the sheet, or at once where nothing is left to
 * share (an old bean frozen without a weight, a bag brewed empty), then the
 * message with "Undo"; a bag brewed empty is offered to the archive there.
 */
@Service()
export class BeanThawFlow {
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly beanStore = inject(BeanStore);
  private readonly usage = inject(BeanUsageStore).usage;
  private readonly commands = inject(BeanFreezeCommands);
  private readonly photoCopies = inject(BeanPhotoCopies);
  private readonly clock = inject(AppClock);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiLog = inject(UILog);
  private readonly language = appLanguage();
  private readonly text = appText();

  /** Resolves the uuid of the card to show afterwards; none when nothing was thawed. */
  public async thaw(bean: DeepReadonly<IBean>): Promise<string | undefined> {
    const brewed = (this.usage().get(bean.config.uuid) ?? NO_USAGE).grams;
    const answer =
      freezeRest(bean.weight, brewed) > 0
        ? await this.ask(bean)
        : await this.thawAtOnce(bean);
    if (!answer) {
      return undefined;
    }
    // Without the bean: the event counts thawings only.
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.UNFREEZE,
    );
    void this.offerUndo(bean, answer);
    return answer.thawed.uuid;
  }

  private async ask(
    bean: DeepReadonly<IBean>,
  ): Promise<ThawAnswer | undefined> {
    const { data, role } = await openSheet<ThawAnswer>(this.modalController, {
      component: BeanThawSheetComponent,
      props: { bean },
      tablet: this.tabletLayout.tablet(),
    });
    return role === THAWED_ROLE ? data : undefined;
  }

  /**
   * Nothing to share, as an old bean frozen without a weight or a bag brewed
   * empty: thawed whole at once, with "Undo".
   */
  private async thawAtOnce(
    bean: DeepReadonly<IBean>,
  ): Promise<ThawAnswer | undefined> {
    let thawed: Thawed | undefined;
    try {
      thawed = await this.commands.thaw(bean.config.uuid, {
        mode: 'whole',
        grams: 0,
        date: new Date(this.clock.now()).toISOString(),
      });
    } catch (error) {
      this.uiLog.error('Thaw bean - Not stored', error);
    }
    if (!thawed) {
      await this.uiAlert.showMessage(
        'BEAN_THAW_NOTHING_THAWED',
        'CARE',
        undefined,
        true,
      );
      return undefined;
    }
    return { thawed, photos: [] };
  }

  private async offerUndo(
    bean: DeepReadonly<IBean>,
    answer: ThawAnswer,
  ): Promise<void> {
    const { thawed } = answer;
    const name = bean.name;
    const brewed = (this.usage().get(bean.config.uuid) ?? NO_USAGE).grams;
    const empty =
      thawed.mode === 'whole' &&
      amount(bean.weight) > 0 &&
      freezeRest(bean.weight, brewed) === 0;
    const key =
      thawed.mode === 'part'
        ? 'BEAN_THAW_DONE_PART'
        : empty
          ? 'BEAN_THAW_DONE_EMPTY'
          : 'BEAN_THAW_DONE';
    const undo = await this.uiToast.showUndoToast(
      key,
      { name, grams: gramsText(thawed.grams, this.language()) },
      empty
        ? {
            also: [
              {
                text: this.text('BEANS_CONSUMED'),
                done: '',
                said: '',
                closes: true,
                run: () => this.archive(bean.config.uuid),
              },
            ],
          }
        : {},
    );
    if (!undo) {
      return;
    }
    if (await this.commands.undo(thawed.done)) {
      await this.photoCopies.remove(answer.photos);
      this.uiToast.announceUndone();
      return;
    }
    await this.uiAlert.showMessage(
      'BEAN_THAW_UNDO_FAILED',
      'CARE',
      undefined,
      true,
    );
  }

  /** "Archive" of the message: the archive sheet of the bag, as stored now. */
  private async archive(uuid: string): Promise<boolean> {
    const bag = this.beanStore.byUuid().get(uuid);
    if (!bag) {
      return false;
    }
    try {
      await this.uiBeanHelper.archiveBeanWithRatingQuestion(toLegacyBean(bag));
      return true;
    } catch (error) {
      this.uiLog.error('Thaw bean - Archive sheet not shown', error);
      return false;
    }
  }
}
