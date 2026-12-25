import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { UIImage } from '../../../../services/uiImage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import {
  NEW,
  open,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import type { KeptEntry } from '../../../../stores/brews/brew-entry-open-rules';
import { BrewDrafts } from '../brew-drafts';
import { KeptDraft } from '../kept-draft';
import { PhotoFiles } from './photo-files';
import { ShownMessages } from './shown-messages';

const KEPT = 'BREW_LEAVE.DRAFT_KEPT · BREW_LEAVE.DISCARD';
const DISCARDED = 'BREW_LEAVE.DRAFT_DISCARDED · TOAST_UNDO_BUTTON';
const DISCARD = 'BREW_LEAVE.DISCARD';
const UNDO = 'TOAST_UNDO_BUTTON';

describe('a brew that is left before its shot', () => {
  let drafts: BrewDrafts;
  let draft: KeptDraft;
  let messages: ShownMessages;
  let files: PhotoFiles;

  beforeEach(() => {
    messages = new ShownMessages();
    files = new PhotoFiles();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: {} },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIToast, useValue: messages },
        ...files.providers(['photos/stored.jpg']),
      ],
    });
    drafts = TestBed.inject(BrewDrafts);
    draft = TestBed.inject(KeptDraft);
  });

  /** With photos that were taken in its form. */
  function brew(uuid: string, ...photos: string[]): KeptEntry {
    const opened = open(NEW, undefined, { uuid });
    const owner = opened.entry.photos;
    owner.attachments = photos;
    photos.forEach((path) => TestBed.inject(UIImage).photoAdded(owner, path));
    return { ...opened, at: 100 };
  }

  const heard = () => new Promise((resolve) => setTimeout(resolve));

  it('waits for the next "+", which its message says', () => {
    const mine = brew('mine');

    drafts.keep(mine);
    void drafts.tellKept();

    expect(draft.get()).toBe(mine);
    expect(messages.texts).toEqual([KEPT]);
  });

  it('takes the place of the one before, whose photos nobody will see again', async () => {
    drafts.keep(brew('first', 'photos/1.jpg', 'photos/stored.jpg'));
    drafts.keep(brew('second', 'photos/2.jpg'));
    await heard();

    expect(draft.get()?.entry.uuid).toBe('second');
    expect(files.deleted).toEqual(['photos/1.jpg']);
  });

  it('keeps its photos when it is put aside once more', async () => {
    const mine = brew('mine', 'photos/1.jpg');
    drafts.keep(mine);
    drafts.keep({ ...mine, at: 200 });
    await heard();

    expect(draft.get()?.at).toBe(200);
    expect(files.deleted).toEqual([]);
  });

  it('is given up with its message, and comes back with "Undo" as it was', async () => {
    const mine = brew('mine', 'photos/1.jpg');
    drafts.keep(mine);
    void drafts.tellKept();

    await messages.tap(DISCARD);
    expect(draft.get()).toBeUndefined();
    expect(messages.texts).toEqual([DISCARDED]);
    expect(files.deleted).toEqual([]);

    await messages.tap(UNDO);
    expect(draft.get()).toBe(mine);
    expect(messages.texts).toEqual(['BREW_LEAVE.DRAFT_BACK']);
    await messages.timeOut();
    expect(files.deleted).toEqual([]);
  });

  it('speaks at the foot of the list, with keys that are in reach', async () => {
    drafts.keep(brew('mine'));
    void drafts.tellKept();
    expect(messages.above).toEqual([undefined]);
    expect(messages.areInReach).toBeTrue();

    await messages.tap(DISCARD);
    expect(messages.areInReach).toBeTrue();

    await messages.tap(UNDO);
    expect(messages.texts).toEqual(['BREW_LEAVE.DRAFT_BACK']);
    expect(messages.areInReach).toBeTrue();
  });

  it('keeps the files of its photos until nobody can bring it back', async () => {
    void drafts.discard(brew('mine', 'photos/1.jpg'));
    await heard();
    expect(messages.texts).toEqual([DISCARDED]);
    expect(files.deleted).toEqual([]);

    await messages.timeOut();
    expect(draft.get()).toBeUndefined();
    expect(files.deleted).toEqual(['photos/1.jpg']);
  });

  it('leaves another brew that waits alone: then nothing can come back in its place', async () => {
    const waits = brew('waits', 'photos/1.jpg');
    drafts.keep(waits);

    void drafts.discard(brew('mine', 'photos/2.jpg'));
    await heard();

    expect(draft.get()).toBe(waits);
    expect(messages.texts).toEqual([]);
    expect(files.deleted).toEqual(['photos/2.jpg']);
  });

  it('has no message once a form is open again', async () => {
    void drafts.discard(brew('mine', 'photos/1.jpg'));
    drafts.endMessage();
    await heard();

    expect(messages.texts).toEqual([]);
    expect(files.deleted).toEqual(['photos/1.jpg']);
  });

  it('is gone for good with a shot that is thrown away', async () => {
    const mine = brew('mine', 'photos/1.jpg');
    drafts.keep(mine);

    drafts.giveUp(mine);
    await heard();

    expect(draft.get()).toBeUndefined();
    expect(messages.texts).toEqual([]);
    expect(files.deleted).toEqual(['photos/1.jpg']);
  });

  it('that waits stays when another one is given up for good', () => {
    const waits = brew('waits');
    drafts.keep(waits);

    drafts.giveUp(brew('mine'));

    expect(draft.get()).toBe(waits);
  });
});
