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

/** The message after a write, and the numbers in it. */
interface PackMessage {
  readonly key: string;
  readonly params: Record<string, string>;
}

/**
 * Putting bags of one coffee on one card, taking one of them off it, or
 * separating all of them. `show` is called once their cards have changed,
 * `undone` once that was taken back.
 */
@Service()
export class BeanPackFlow {
  private readonly packs = inject(PackGroupCommands);
  private readonly packGroups = inject(PackGroupStore);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly language = appLanguage();

  /** Joins the bags of `uuids`, and no longer suggests to join those of `leftOut` with them. */
  public join(
    uuids: readonly string[],
    leftOut: readonly string[],
    show: (uuid: string) => void,
    undone: () => void,
  ): Promise<void> {
    const [first, ...others] = uuids;
    return this.change(
      first,
      () => this.packs.join(others, first, leftOut),
      () => this.counted('BEAN_PACK_JOINED', this.bagsWith(first)),
      show,
      undone,
    );
  }

  public takeOut(
    uuid: string,
    show: (uuid: string) => void,
    undone: () => void,
  ): Promise<void> {
    return this.change(
      uuid,
      () => this.packs.takeOut(uuid),
      () => ({ key: 'BEAN_PACK_TAKEN_OUT', params: {} }),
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
    const message = this.counted('BEAN_PACK_SEPARATED', this.bagsWith(uuid));
    return this.change(
      uuid,
      () => this.packs.separate(group),
      () => message,
      show,
      undone,
    );
  }

  /** How many bags are on the card of this bean. */
  private bagsWith(uuid: string): number {
    const group = this.packGroups.groupOf().get(uuid);
    return this.packGroups.groups().get(group)?.length ?? 0;
  }

  private counted(prefix: string, count: number): PackMessage {
    return {
      key: countKey(prefix, count, this.language()).key,
      params: { count: numberText(count, this.language(), { max: 0 }) },
    };
  }

  /** Changes what shares a card, with Undo in the message after it. */
  private async change(
    uuid: string,
    write: () => Promise<PacksDone | undefined>,
    message: () => PackMessage,
    show: (uuid: string) => void,
    undone: () => void,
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
    void this.offerUndo(message(), done, undone);
  }

  private async offerUndo(
    { key, params }: PackMessage,
    done: PacksDone,
    undone: () => void,
  ): Promise<void> {
    if (
      (await this.uiToast.showUndoToast(key, params)) &&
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
