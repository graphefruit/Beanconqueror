import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { IBrew } from '../../../../interfaces/brew/iBrew';
import type { PhotoAction } from '../../../../popover/photo-popover/photo-popover.component';
import { UIImage } from '../../../../services/uiImage';
import {
  brewAt,
  kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { buttonsIn, tap } from '../../../../test-utils/tap';
import { BrewAnew } from '../brew-anew';
import { BrewFormSave } from '../brew-form-save';
import { BrewNewPage } from '../brew-new.page';
import { BrewStoredPage } from '../brew-stored.page';
import { OpenedForm } from './opened-form';

const REMOVED = 'PHOTO_REMOVED_UNDO · TOAST_UNDO_BUTTON';

const STORED = {
  ...brewAt(50, { bean: 'kenya', method_of_preparation: 'v60' }),
  attachments: ['old.jpg'],
} as unknown as IBrew;

describe('the photos of a brew in its form', () => {
  let form: OpenedForm<BrewNewPage | BrewStoredPage>;
  let images: UIImage;

  beforeEach(() => runFramesAtOnce());
  afterEach(() => form.close());

  async function open(
    page: Type<BrewNewPage | BrewStoredPage> = BrewNewPage,
  ): Promise<void> {
    const isStored = page === BrewStoredPage;
    form = new OpenedForm(
      page,
      isStored ? { brew: STORED } : {},
      kitchen(isStored ? { brews: [{ ...STORED }] } : {}),
    );
    images = TestBed.inject(UIImage);
    await form.filled();
  }

  const photos = () => form.brew.asBrew().attachments;
  const shown = () =>
    buttonsIn(form.find('photo-add'))
      .map(({ name }) => name)
      .filter((name) => name.startsWith('Photo ')).length;

  async function settled(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await form.drawn();
  }
  async function add(...paths: string[]): Promise<void> {
    spyOn(images, 'pickPhotos').and.resolveTo(paths);
    tap(form.element, 'Add Photo');
    await settled();
  }
  /** Opens a photo in full and closes it with this. */
  async function view(index: number, action: PhotoAction): Promise<void> {
    spyOn(images, 'openPhoto').and.resolveTo(action);
    form.all('photo-add .thumb')[index].click();
    await settled();
  }

  it('are part of the brew as soon as they were added, and make it one that is begun', async () => {
    await open();
    expect(form.brew.isBegun()).toBeFalse();

    await add('one.jpg', 'two.jpg');

    expect(photos()).toEqual(['one.jpg', 'two.jpg']);
    expect(shown()).toBe(2);
    expect(form.brew.isBegun()).toBeTrue();
  });

  it('come back with "Undo", at their place and with their file', async () => {
    await open();
    await add('one.jpg', 'two.jpg');
    await view(0, 'delete');
    expect(photos()).toEqual(['two.jpg']);
    expect(form.messages.texts).toEqual([REMOVED]);
    expect(form.messages.above).toEqual([form.find('app-form-foot')]);

    await form.messages.tap('TOAST_UNDO_BUTTON');
    await form.drawn();

    expect(photos()).toEqual(['one.jpg', 'two.jpg']);
    expect(shown()).toBe(2);
    expect(form.messages.undone).toBe(1);
    expect(form.files.deleted).toEqual([]);
  });

  it('leave no file behind once nobody can have them back', async () => {
    await open();
    await add('one.jpg', 'two.jpg');
    await view(0, 'delete');
    expect(form.files.deleted).toEqual([]);

    await form.messages.timeOut();

    expect(photos()).toEqual(['two.jpg']);
    expect(form.files.deleted).toEqual(['one.jpg']);
  });

  it('cannot come back any more once the brew is being saved without them', async () => {
    await open();
    await add('one.jpg', 'two.jpg');
    await view(0, 'delete');

    await form.get(BrewFormSave).save();

    expect(form.messages.texts).not.toContain(REMOVED);
    expect(form.files.deleted).toEqual(['one.jpg']);
  });

  it('are in the brew also where somebody saves it while a photo is still coming', async () => {
    await open();
    let choose: (source: string) => void;
    spyOn(images as never, 'chooseSource' as never).and.returnValue(
      new Promise((resolve) => (choose = resolve)) as never,
    );
    spyOn(images as never, 'takePhoto' as never).and.resolveTo(
      'late.jpg' as never,
    );
    tap(form.element, 'Add Photo');
    await settled();

    const saved = form.get(BrewFormSave).save();
    await settled();
    expect(form.stores.tried).toEqual([]);

    choose('CAMERA');
    await saved;
    expect(form.stores.tried.length).toBe(1);
    expect(form.stores.tried[0].brew.attachments).toEqual(['late.jpg']);
  });

  it('leave that of a stored brew alone until it is saved without them', async () => {
    await open(BrewStoredPage);
    await view(0, 'delete');
    await form.messages.timeOut();
    expect(photos()).toEqual([]);
    expect(STORED.attachments).toEqual(['old.jpg']);
    expect(form.files.deleted).toEqual([]);

    // As the save does it, by the one object that the entry has kept.
    await images.deleteRemovedPhotos(form.brew.entry().photos);
    expect(form.files.deleted).toEqual(['old.jpg']);
  });

  it('keep the file of a stored one that somebody wanted back', async () => {
    await open(BrewStoredPage);
    await view(0, 'delete');
    await form.messages.tap('TOAST_UNDO_BUTTON');

    await images.deleteRemovedPhotos(form.brew.entry().photos);

    expect(photos()).toEqual(['old.jpg']);
    expect(form.files.deleted).toEqual([]);
  });

  it('come back with a brew that was given up for a new one, but for one that was off it already', async () => {
    await open();
    await add('one.jpg', 'two.jpg');
    await view(0, 'delete');
    void form.get(BrewAnew).begin();
    await settled();

    expect(photos()).toEqual([]);
    expect(shown()).toBe(0);
    // Its message has gone with the photos that it belonged to.
    expect(form.messages.texts).not.toContain(REMOVED);
    expect(form.files.deleted).toEqual(['one.jpg']);

    await form.messages.tap('TOAST_UNDO_BUTTON');
    await form.drawn();
    expect(photos()).toEqual(['two.jpg']);
    expect(shown()).toBe(1);
    expect(form.files.deleted).toEqual(['one.jpg']);
  });

  it('are no longer added once the form has closed, and their files go', async () => {
    await open();
    let comes: (paths: string[]) => void;
    spyOn(images, 'pickPhotos').and.returnValue(
      new Promise<string[]>((resolve) => (comes = resolve)),
    );
    tap(form.element, 'Add Photo');
    form.close();

    comes(['late.jpg']);
    await new Promise((resolve) => setTimeout(resolve));

    expect(form.files.deleted).toEqual(['late.jpg']);
  });
});
