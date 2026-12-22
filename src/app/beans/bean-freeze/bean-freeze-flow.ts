import { inject, InjectionToken, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { Clipboard } from '@capacitor/clipboard';

import { openSheet } from '../../../components/ui/sheet/open-sheet';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { IBean } from '../../../interfaces/bean/iBean';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UILog } from '../../../services/uiLog';
import { ToastAction, UIToast } from '../../../services/uiToast';
import { BeanFreezeCommands } from '../../../stores/beans/bean-freeze-commands';
import { FreezeDone, spelledId } from '../../../stores/beans/bean-freeze-rules';
import { BeanStore, toLegacyBean } from '../../../stores/beans/bean.store';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  ARCHIVE_ROLE,
  BeanFreezeSheetComponent,
  FreezeAnswer,
  FROZEN_ROLE,
} from './bean-freeze-sheet.component';
import { BeanPhotoCopies } from './bean-photo-copies';

/** Where "Copy IDs" writes; unit tests replace it. */
export const FREEZE_CLIPBOARD = new InjectionToken<
  Pick<typeof Clipboard, 'write'>
>('FREEZE_CLIPBOARD', { providedIn: 'root', factory: () => Clipboard });

/** The message names this many frozen ids; "Copy IDs" copies all. */
const SHOWN_IDS = 8;

/**
 * "Freeze" of the bean menu: the sheet, then what follows the freezing, the
 * archive sheet for a used up bag with brews and the message with the
 * frozen ids, "Copy IDs" and "Undo".
 */
@Service()
export class BeanFreezeFlow {
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly beanStore = inject(BeanStore);
  private readonly commands = inject(BeanFreezeCommands);
  private readonly photoCopies = inject(BeanPhotoCopies);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiLog = inject(UILog);
  private readonly clipboard = inject(FREEZE_CLIPBOARD);
  private readonly language = appLanguage();
  private readonly text = appText();

  /**
   * Resolves the uuid of the card to show afterwards; none when nothing was
   * frozen. `show` brings that card into view before the message; where the
   * list hides it by what it shows, it returns how to show it, offered in
   * the message as "Show".
   */
  public async freeze(
    bean: DeepReadonly<IBean>,
    show: (uuid: string) => (() => void) | undefined = () => undefined,
  ): Promise<string | undefined> {
    const { data, role } = await openSheet<FreezeAnswer>(this.modalController, {
      component: BeanFreezeSheetComponent,
      props: { bean },
      tablet: this.tabletLayout.tablet(),
    });
    if (role === ARCHIVE_ROLE) {
      await this.uiBeanHelper.archiveBeanWithRatingQuestion(toLegacyBean(bean));
      return undefined;
    }
    if (role !== FROZEN_ROLE || !data) {
      return undefined;
    }
    // Without the bean: the event counts freezings only.
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.FREEZE,
    );
    let done = data.frozen.done;
    if (data.frozen.end === 'archive') {
      done = await this.archive(done);
    }
    const shown = done.portions[0] ?? bean.config.uuid;
    void this.offerUndo(bean.name, data, done, show(shown));
    return shown;
  }

  /** A used up bag with brews: rated and archived, never silently. */
  private async archive(done: FreezeDone): Promise<FreezeDone> {
    const uuid = done.before.config.uuid;
    const bag = this.beanStore.byUuid().get(uuid);
    try {
      if (bag) {
        await this.uiBeanHelper.archiveBeanWithRatingQuestion(
          toLegacyBean(bag),
        );
      }
    } catch (error) {
      this.uiLog.error('Freeze bean - Archive sheet not shown', error);
    }
    return { ...done, after: this.beanStore.byUuid().get(uuid) ?? done.after };
  }

  private async offerUndo(
    name: string,
    answer: FreezeAnswer,
    done: FreezeDone,
    showHidden: (() => void) | undefined,
  ): Promise<void> {
    const ids = answer.frozen.ids;
    const archived = !!done.after?.finished && !done.before.finished;
    const key =
      answer.frozen.end === 'whole'
        ? 'BEAN_FREEZE_DONE_WHOLE'
        : pluralKey(
            archived ? 'BEAN_FREEZE_DONE_ARCHIVED' : 'BEAN_FREEZE_DONE',
            ids.length,
            this.language(),
          );
    const shown = ids.slice(0, SHOWN_IDS);
    const more = ids.length > SHOWN_IDS ? ', …' : '';
    const params = { count: String(ids.length), name };
    const undo = await this.uiToast.showUndoToast(
      key,
      { ...params, ids: shown.join(', ') + more },
      {
        said: this.text(key, {
          ...params,
          ids: shown.map(spelledId).join(', ') + more,
        }),
        also: [
          {
            text: this.text(
              pluralKey('BEAN_FREEZE_COPY_IDS', ids.length, this.language()),
            ),
            done: this.text('BEAN_FREEZE_COPIED'),
            said: this.text('COPIED_TO_CLIPBOARD_SUCCESSFULLY'),
            run: () => this.copy(ids),
          },
          ...(showHidden ? [this.showAction(showHidden)] : []),
        ],
      },
    );
    if (!undo) {
      return;
    }
    if (await this.commands.undo(done)) {
      await this.photoCopies.remove(answer.photos);
      this.uiToast.announceUndone();
      return;
    }
    await this.uiAlert.showMessage(
      'BEAN_FREEZE_UNDO_FAILED',
      'CARE',
      undefined,
      true,
    );
  }

  /** "Show": the list adds the frozen beans; "Undo" stays at hand. */
  private showAction(show: () => void): ToastAction {
    return {
      text: this.text('BEAN_FREEZE_SHOW'),
      done: this.text('BEAN_FREEZE_SHOWN'),
      said: this.text('BEAN_FREEZE_SHOWN_A11Y'),
      run: () => {
        show();
        return Promise.resolve(true);
      },
    };
  }

  private async copy(ids: readonly string[]): Promise<boolean> {
    try {
      await this.clipboard.write({ string: ids.join(', ') });
      return true;
    } catch (error) {
      this.uiLog.error('Freeze bean - Ids not copied', error);
      return false;
    }
  }
}
