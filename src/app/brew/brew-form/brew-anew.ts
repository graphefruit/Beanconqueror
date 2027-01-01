import {
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injectable,
  untracked,
} from '@angular/core';

import { UIImage } from '../../../services/uiImage';
import type { KeptEntry } from '../../../stores/brews/brew-entry-open-rules';
import { photosSince } from '../../../stores/brews/brew-entry-undo-rules';
import { isUnderWay } from '../../../stores/brews/field-use-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { BrewDrafts } from './brew-drafts';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormSave } from './brew-form-save';
import { BREW_SESSION } from './brew-form-session';
import { formFoot } from './form-foot';
import { KeptDraft } from './kept-draft';

/**
 * Gives the brew of a form up for a new one, without leaving the form. It can be had back as long
 * as its message stands, which goes on over the list where the form closes meanwhile, and which is
 * over with the tap on "Start".
 */
@Injectable()
export class BrewAnew {
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  private readonly clock = inject(AppClock);
  private readonly brew = inject(BrewEntryState);
  private readonly editor = inject(BrewEntryEditor);
  private readonly saving = inject(BrewFormSave);
  private readonly draft = inject(KeptDraft);
  private readonly drafts = inject(BrewDrafts);
  private readonly images = inject(UIImage);

  constructor() {
    const { state } = inject(BREW_SESSION);
    effect(() => {
      if (isUnderWay(state())) {
        untracked(() => this.drafts.endMessage());
      }
    });
  }

  public async begin(): Promise<void> {
    const brew = this.brew.kept(Math.floor(this.clock.take() / 1000));
    const draft = this.draft.get();
    if (!this.editor.beginAnew()) {
      return;
    }
    this.draft.drop(brew.entry.uuid);
    const isWanted = await this.drafts.tellDiscarded({
      until: this.destroyRef,
      above: formFoot(this.page),
    });
    if (isWanted) {
      if (!this.takeBack(draft)) {
        // The new one has begun, is being saved or closes in this very moment.
        this.drafts.keep(brew);
        this.drafts.tellBack();
      }
    } else if (this.destroyRef.destroyed) {
      void this.drafts.discard(brew);
    } else if (!this.isOpen(brew)) {
      this.drafts.giveUp(brew);
    }
  }

  private isOpen({ entry }: KeptEntry): boolean {
    return this.brew.entry().uuid === entry.uuid;
  }

  /** With the photos that the new brew has got; `draft` is what waited for "+" before. */
  private takeBack(draft: KeptEntry | undefined): boolean {
    if (this.saving.holdsItsBrew()) {
      return false;
    }
    const { anew } = this.brew.undos();
    const added = anew ? photosSince(this.brew.entry(), anew) : [];
    if (!this.editor.takeBack('anew')) {
      return false;
    }
    const { photos } = this.brew.entry();
    photos.attachments = [...photos.attachments, ...added];
    added.forEach((path) => this.images.photoAdded(photos, path));
    this.editor.photosChanged();
    if (draft && this.isOpen(draft)) {
      this.draft.keep(draft);
    }
    this.drafts.tellBack({ above: formFoot(this.page) });
    return true;
  }
}
