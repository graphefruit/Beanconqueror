import { inject, Service } from '@angular/core';

import { storedOrReported } from '../../classes/storedOrReported';
import { appLanguage } from '../../services/i18n/app-language';
import { UIAlert } from '../../services/uiAlert';
import { UIToast } from '../../services/uiToast';
import {
  PackGroupCommands,
  PacksDone,
} from '../../stores/beans/pack-group-commands';
import { PackGroupStore } from '../../stores/beans/pack-group.store';
import { countKey } from '../../stores/core/count-key';
import { numberText } from '../../stores/core/number-text';

/**
 * Taking one of the bags of a coffee off their shared card, or separating all
 * of them. `show` is called once they have cards of their own, `undone` once
 * that was taken back.
 */
@Service()
export class BeanPartFlow {
  private readonly packs = inject(PackGroupCommands);
  private readonly packGroups = inject(PackGroupStore);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly language = appLanguage();

  public takeOut(
    uuid: string,
    show: (uuid: string) => void,
    undone: () => void,
  ): Promise<void> {
    return this.part(
      uuid,
      () => this.packs.takeOut(uuid),
      'BEAN_PACK_TAKEN_OUT',
      show,
      undone,
    );
  }

  public separate(
    uuid: string,
    show: (uuid: string) => void,
    undone: () => void,
  ): Promise<void> {
    const group = this.packGroups.groupOf().get(uuid);
    const count = this.packGroups.groups().get(group)?.length ?? 0;
    return this.part(
      uuid,
      () => this.packs.separate(group),
      countKey('BEAN_PACK_SEPARATED', count, this.language()).key,
      show,
      undone,
      { count: numberText(count, this.language(), { max: 0 }) },
    );
  }

  /** Gives bags of one coffee cards of their own, with Undo in the message after it. */
  private async part(
    uuid: string,
    write: () => Promise<PacksDone | undefined>,
    message: string,
    show: (uuid: string) => void,
    undone: () => void,
    params: Record<string, string> = {},
  ): Promise<void> {
    let done: PacksDone | undefined;
    const isStored = await storedOrReported(this.uiAlert, async () => {
      done = await write();
      return done !== undefined;
    });
    if (!isStored) {
      return;
    }
    show(uuid);
    void this.offerUndo(message, params, done, undone);
  }

  private async offerUndo(
    message: string,
    params: Record<string, string>,
    done: PacksDone,
    undone: () => void,
  ): Promise<void> {
    if (
      (await this.uiToast.showUndoToast(message, params)) &&
      (await storedOrReported(
        this.uiAlert,
        async () => (await this.packs.undo(done)) === 'undone',
      ))
    ) {
      this.uiToast.announceUndone();
      undone();
    }
  }
}
