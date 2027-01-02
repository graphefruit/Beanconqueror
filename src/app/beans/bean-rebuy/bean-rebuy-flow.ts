import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { storedOrReported } from '../../../classes/storedOrReported';
import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { IBean } from '../../../interfaces/bean/iBean';
import { appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import type { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIToast } from '../../../services/uiToast';
import { Rebuy, rebuyOf } from '../../../stores/beans/bean-rebuy-rules';
import { isSelfRoasted } from '../../../stores/beans/bean-rules';
import { BeanStore, toLegacyBean } from '../../../stores/beans/bean.store';
import {
  PackGroupCommands,
  PacksDone,
  PacksUndo,
} from '../../../stores/beans/pack-group-commands';
import { DeepReadonly } from '../../../stores/core/read-only';
import { BeanPhotoCopies } from '../bean-freeze/bean-photo-copies';
import {
  ALL_FIELDS_ROLE,
  BeanRebuySheetComponent,
  BOUGHT_ROLE,
  RebuyDraft,
} from './bean-rebuy-sheet.component';

/** The bean form, handed over by the menu: this flow would else lead back to itself. */
type BeanForms = Pick<UIBeanHelper, 'repeatBean' | 'rebuyInForm'>;

/**
 * "Buy again": the sheet, on request the bean form with what it holds, and
 * then the message with "Undo". A bean roasted by the user is copied in the
 * form, as nobody buys it.
 */
@Service()
export class BeanRebuyFlow {
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly beanStore = inject(BeanStore);
  private readonly packs = inject(PackGroupCommands);
  private readonly photoCopies = inject(BeanPhotoCopies);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly t = appText();

  /**
   * `show` brings the new bag into view before the message; where the list
   * hides it, it returns how to show it, offered in the message as "Show".
   * `undone` is called once the bag was taken back.
   */
  public async rebuy(
    bean: DeepReadonly<IBean>,
    forms: BeanForms,
    show: (uuid: string) => (() => void) | undefined,
    undone: () => void,
  ): Promise<void> {
    if (isSelfRoasted(bean)) {
      await forms.repeatBean(toLegacyBean(bean));
      return;
    }
    const rebuy = rebuyOf(this.beanStore.entries(), bean.config.uuid);
    const done = rebuy && (await this.ask(rebuy, forms));
    if (done?.bought) {
      void this.offerUndo(done, show(done.bought.config.uuid), undone);
    }
  }

  private async ask(
    rebuy: Rebuy,
    forms: BeanForms,
  ): Promise<PacksDone | undefined> {
    const { data, role } = await openSheet<PacksDone | RebuyDraft>(
      this.modalController,
      {
        component: BeanRebuySheetComponent,
        props: { rebuy },
        tablet: this.tabletLayout.tablet(),
        focus: true,
      },
    );
    if (role === BOUGHT_ROLE) {
      return data as PacksDone;
    }
    if (role !== ALL_FIELDS_ROLE) {
      return undefined;
    }
    const { bean, join, changed } = data as RebuyDraft;
    return forms.rebuyInForm({
      template: { ...bean, attachments: rebuy.photos },
      buyDate: bean.buyDate,
      rebuy: { from: rebuy.from, join, changed },
    });
  }

  private async offerUndo(
    done: PacksDone,
    showHidden: (() => void) | undefined,
    undone: () => void,
  ): Promise<void> {
    const undo = await this.uiToast.showUndoToast(
      'BEAN_PACK_ADDED',
      {},
      showHidden && {
        also: [
          {
            text: this.t('BEAN_FREEZE_SHOW'),
            done: this.t('BEAN_FREEZE_SHOWN'),
            said: this.t('BEAN_PACK_ADDED_SHOWN_SCREEN_READER'),
            run: () => {
              showHidden();
              return Promise.resolve(true);
            },
          },
        ],
      },
    );
    if (!undo) {
      return;
    }
    let result = 'failed' as PacksUndo;
    const isAnswered = await storedOrReported(this.uiAlert, async () => {
      result = await this.packs.undo(done);
      return result !== 'failed';
    });
    if (!isAnswered) {
      return;
    }
    if (result === 'inUse') {
      await this.uiAlert.showMessage(
        'BEAN_PACK_UNDO_IN_USE',
        'CARE',
        undefined,
        true,
      );
      return;
    }
    // Each its own copy, which no other bean refers to.
    await this.photoCopies.remove(done.bought.attachments);
    this.uiToast.announceUndone();
    undone();
  }
}
