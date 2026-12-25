import { inject, Service } from '@angular/core';

import { UIImage } from '../../../services/uiImage';
import { UIToast, type FootMessage } from '../../../services/uiToast';
import type { KeptEntry } from '../../../stores/brews/brew-entry-open-rules';
import { KeptDraft } from './kept-draft';

/** Only the last thing that became of a draft is said, and each in the same place. */
const MESSAGE = { key: 'brew-draft', inReach: true } as const;

/**
 * Puts a brew that is left aside as the draft, or gives it up, and says so with the key that takes
 * that back. The form it was in is gone by then, so this outlives it. The files of its photos stay
 * as long as somebody can bring it back.
 */
@Service()
export class BrewDrafts {
  private readonly draft = inject(KeptDraft);
  private readonly images = inject(UIImage);
  private readonly toast = inject(UIToast);

  /** It waits for the next "+", in the place of the brew that has waited until now. */
  public keep(brew: KeptEntry): void {
    const before = this.draft.get();
    this.draft.keep(brew);
    if (before && !isSame(before, brew)) {
      this.deletePhotos(before);
    }
  }

  /** "Draft kept", with a key that discards it. */
  public async tellKept(): Promise<void> {
    const brew = this.draft.get();
    const isDiscarded = await this.toast.showActionToast(
      'BREW_LEAVE.DRAFT_KEPT',
      'BREW_LEAVE.DISCARD',
      MESSAGE,
    );
    if (isDiscarded) {
      await this.discard(brew);
    }
  }

  /** It can be had back as long as its message stands, unless another brew waits as the draft. */
  public async discard(brew: KeptEntry): Promise<void> {
    this.draft.drop(brew.entry.uuid);
    if (this.draft.get() || !(await this.tellDiscarded())) {
      this.deletePhotos(brew);
      return;
    }
    this.keep(brew);
    this.tellBack();
  }

  /** "Draft discarded"; resolves to whether somebody wants it back. */
  public tellDiscarded(
    at: Pick<FootMessage, 'until' | 'above'> = {},
  ): Promise<boolean> {
    return this.toast.showUndoToast('BREW_LEAVE.DRAFT_DISCARDED', undefined, {
      ...at,
      ...MESSAGE,
    });
  }

  public tellBack(at: Pick<FootMessage, 'above'> = {}): void {
    void this.toast.showInfoToastBottom('BREW_LEAVE.DRAFT_BACK', {
      ...at,
      ...MESSAGE,
    });
  }

  /** For good, as somebody has said so to a question. */
  public giveUp(brew: KeptEntry): void {
    this.draft.drop(brew.entry.uuid);
    this.deletePhotos(brew);
  }

  /** What it says is over, as another brew is open or has begun. */
  public endMessage(): void {
    this.toast.closeToast(MESSAGE.key);
  }

  private deletePhotos({ entry }: KeptEntry): void {
    void this.images.deleteAddedPhotos(entry.photos);
  }
}

function isSame(one: KeptEntry, other: KeptEntry): boolean {
  return one.entry.uuid === other.entry.uuid;
}
