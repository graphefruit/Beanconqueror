import { inject, Service, Type } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { storedOrReported } from '../../../classes/storedOrReported';
import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { BeanStore } from '../../../stores/beans/bean.store';
import { PackGroupCommands } from '../../../stores/beans/pack-group-commands';
import { PackSuggestion } from '../../../stores/beans/pack-suggestion-rules';
import { BeanPackFlow } from '../bean-pack-flow';
import {
  BeanJoinSheetComponent,
  JoinChoice,
} from './bean-join-sheet.component';
import {
  BeanSameSheetComponent,
  NEVER_ROLE,
} from './bean-same-sheet.component';

/** What the list does after a suggestion was answered. */
export interface SuggestionAnswered {
  /** Shows the card that they are on now. */
  readonly show: (uuid: string) => void;
  /** They are no longer suggested. */
  readonly declined: () => void;
  readonly undone: () => void;
}

/** Joining bags of one coffee: by hand, and as the app suggests it. Each can be undone. */
@Service()
export class BeanJoinFlow {
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly beanStore = inject(BeanStore);
  private readonly packs = inject(PackGroupCommands);
  private readonly packFlow = inject(BeanPackFlow);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);

  /** Asks which bags go on one card with the one of this bean. */
  public async joinByHand(
    uuid: string,
    show: (uuid: string) => void,
    undone: () => void,
  ): Promise<void> {
    const bean = this.beanStore.byUuid().get(uuid);
    const { data } = await this.ask(BeanJoinSheetComponent, { bean }, true);
    if (data) {
      await this.packFlow.join(data.uuids, data.leftOut, show, undone);
    }
  }

  /** Shows the bags of a suggestion, to join them or never to be asked again. */
  public async answer(
    suggestion: PackSuggestion,
    { show, declined, undone }: SuggestionAnswered,
  ): Promise<void> {
    const { data, role } = await this.ask(
      BeanSameSheetComponent,
      { suggestion },
      false,
    );
    if (role === NEVER_ROLE) {
      await this.decline(suggestion, declined, undone);
    } else if (data) {
      await this.packFlow.join(data.uuids, data.leftOut, show, undone);
    }
  }

  private ask(
    component: Type<unknown>,
    props: Record<string, unknown>,
    steady: boolean,
  ) {
    return openSheet<JoinChoice>(this.modalController, {
      component,
      props,
      steady,
      tablet: this.tabletLayout.tablet(),
      focus: 'title',
    });
  }

  private async decline(
    { key }: PackSuggestion,
    declined: () => void,
    undone: () => void,
  ): Promise<void> {
    const store = (again: boolean) =>
      storedOrReported(this.uiAlert, () => this.packs.declineName(key, again));
    if (!(await store(false))) {
      return;
    }
    declined();
    void this.uiToast
      .showUndoToast('BEAN_PACK_SAME_NEVER_DONE')
      .then(async (undo) => {
        if (undo && (await store(true))) {
          this.uiToast.announceUndone();
          undone();
        }
      });
  }
}
