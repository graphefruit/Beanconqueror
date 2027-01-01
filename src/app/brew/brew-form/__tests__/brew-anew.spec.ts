import { TestBed } from '@angular/core/testing';

import { UIImage } from '../../../../services/uiImage';
import type { KeptEntry } from '../../../../stores/brews/brew-entry-open-rules';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { shotOf } from '../../../../test-utils/stand-in-session';
import { tap } from '../../../../test-utils/tap';
import { BrewAnew } from '../brew-anew';
import { BrewEntryEditor } from '../brew-entry-editor';
import { BrewFormActions } from '../brew-form-actions';
import { BrewFormSave } from '../brew-form-save';
import { BrewNewPage } from '../brew-new.page';
import { KeptDraft } from '../kept-draft';
import { OpenedForm } from './opened-form';

const DISCARDED = 'BREW_LEAVE.DRAFT_DISCARDED · TOAST_UNDO_BUTTON';
const UNDO = 'TOAST_UNDO_BUTTON';

describe('a brew that is begun anew in its form', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(async () => {
    runFramesAtOnce();
    form = new OpenedForm(BrewNewPage);
    await form.filled();
  });

  afterEach(() => form.close());

  const waiting = () => TestBed.inject(KeptDraft).get();
  const note = () => form.brew.entry().draft.values.note;
  const heard = () => new Promise((resolve) => setTimeout(resolve));
  const enterNote = (text: string) =>
    form.get(BrewFormActions).run({ do: 'enter', field: 'note', text });
  const addPhoto = (path: string) => {
    const { photos } = form.brew.entry();
    photos.attachments = [...photos.attachments, path];
    TestBed.inject(UIImage).photoAdded(photos, path);
    form.get(BrewFormActions).run({ do: 'photos' });
  };
  const beginAnew = async () => {
    void form.get(BrewAnew).begin();
    await heard();
  };
  /** This brew waits as the draft as well, as after "+" with one. */
  const keepIt = (): KeptEntry => {
    TestBed.inject(KeptDraft).keep(form.brew.kept(100));
    return waiting();
  };

  it('gives way to a new one, and comes back with "Undo" as it was', async () => {
    enterNote('for guests');
    const draft = keepIt();

    await beginAnew();
    expect(note()).toBe('');
    expect(form.brew.isBegun()).toBeFalse();
    expect(waiting()).toBeUndefined();
    expect(form.messages.texts).toEqual([DISCARDED]);

    await form.messages.tap(UNDO);
    expect(note()).toBe('for guests');
    expect(waiting()).toBe(draft);
    expect(form.messages.texts).toEqual(['BREW_LEAVE.DRAFT_BACK']);
  });

  for (const [when, goes] of Object.entries({
    'the next one is being saved': () => void form.get(BrewFormSave).save(),
    'the form closes': () => void form.modal.element.dismiss(),
  })) {
    it(`waits for the next "+" where somebody wants it back while ${when}`, async () => {
      enterNote('for guests');
      const given = form.brew.entry().uuid;
      await beginAnew();
      let store: (isStored: boolean) => void;
      form.stores.writes = () => new Promise((resolve) => (store = resolve));

      goes();
      await heard();
      await form.messages.tap(UNDO);
      store?.(true);
      await heard();

      expect(note()).toBe('');
      expect(waiting()?.entry.uuid).toBe(given);
      expect(form.messages.texts).toEqual(['BREW_LEAVE.DRAFT_BACK']);
    });
  }

  it('says all of it above the bar, where Tab comes to it from the form', async () => {
    const foot = form.find('app-form-foot');

    await beginAnew();
    expect(form.messages.above).toEqual([foot]);

    await form.messages.tap(UNDO);
    expect(form.messages.texts).toEqual(['BREW_LEAVE.DRAFT_BACK']);
    expect(form.messages.above).toEqual([foot]);
  });

  it('leaves another brew alone that waits as the draft', async () => {
    const draft = keepIt();
    const other = {
      ...draft,
      entry: { ...draft.entry, uuid: 'this morning' },
    };
    TestBed.inject(KeptDraft).keep(other);

    await beginAnew();
    await form.messages.tap(UNDO);

    expect(waiting()).toBe(other);
  });

  it('gets the photos of the new one as well as it comes back', async () => {
    addPhoto('photos/1.jpg');
    const { photos } = form.brew.entry();
    await beginAnew();
    addPhoto('photos/2.jpg');

    await form.messages.tap(UNDO);

    const back = form.brew.entry().photos;
    expect(back).toBe(photos);
    expect(back.attachments).toEqual(['photos/1.jpg', 'photos/2.jpg']);
    const images = TestBed.inject(UIImage);
    expect(images.wasAdded(back, 'photos/2.jpg')).toBeTrue();
    expect(form.files.deleted).toEqual([]);
  });

  it('keeps the files of its photos as long as its message stands', async () => {
    addPhoto('photos/1.jpg');
    await beginAnew();
    expect(form.files.deleted).toEqual([]);

    await form.messages.timeOut();

    expect(form.files.deleted).toEqual(['photos/1.jpg']);
  });

  it('keeps them where it came back without its message', async () => {
    addPhoto('photos/1.jpg');
    await beginAnew();
    form.get(BrewEntryEditor).takeBack('anew');

    await form.messages.timeOut();

    expect(form.files.deleted).toEqual([]);
  });

  it('is not given up while it runs', async () => {
    enterNote('for guests');
    keepIt();
    form.session.start();

    await beginAnew();

    expect(note()).toBe('for guests');
    expect(waiting()).toBeDefined();
    expect(form.messages.texts).toEqual([]);
  });

  describe('is gone for good from the tap on "Start" on', () => {
    const BEGINS: Readonly<Record<string, () => void>> = {
      'as the new one waits for the scale': () => form.session.wait('scale'),
      'as it waits for the machine': () => form.session.wait('machine'),
      'as it starts': () => form.session.state.set({ phase: 'starting' }),
      'as it has begun': () => form.session.start(),
    };
    for (const [when, begin] of Object.entries(BEGINS)) {
      it(when, async () => {
        addPhoto('photos/1.jpg');
        await beginAnew();

        begin();
        await form.drawn();
        await heard();

        expect(form.messages.texts).toEqual([]);
        expect(form.files.deleted).toEqual(['photos/1.jpg']);
      });
    }
  });

  it('waits as the draft where the new one begins as somebody wants it back', async () => {
    enterNote('for guests');
    addPhoto('photos/1.jpg');
    const { uuid } = form.brew.entry();
    await beginAnew();

    form.session.start('scaleWeight');
    await form.messages.tap(UNDO);

    expect(form.brew.entry().uuid).not.toBe(uuid);
    expect(waiting()?.entry.uuid).toBe(uuid);
    expect(form.files.deleted).toEqual([]);
  });

  it('is gone for good once the next one is given up, too', async () => {
    addPhoto('photos/1.jpg');
    await beginAnew();
    addPhoto('photos/2.jpg');

    await beginAnew();

    expect(form.files.deleted).toEqual(['photos/1.jpg']);
    expect(form.messages.texts).toEqual([DISCARDED]);
    await form.messages.tap(UNDO);
    expect(form.brew.entry().photos.attachments).toEqual(['photos/2.jpg']);
  });

  describe('and whose form closes then', () => {
    const closeForm = async () => {
      tap(form.find('app-form-head'), 'Close');
      await heard();
    };
    /** As Angular does it once Ionic has closed the modal. */
    const destroyForm = async () => {
      form.close();
      await heard();
    };

    it('can still come back, as the draft', async () => {
      enterNote('for guests');
      addPhoto('photos/1.jpg');
      const { uuid } = form.brew.entry();
      const { files, messages, questions } = form;
      const kept = TestBed.inject(KeptDraft);
      await beginAnew();

      await closeForm();
      expect(questions.title).toBeUndefined();
      expect(form.closed).toBe(1);
      await destroyForm();
      expect(messages.texts).toEqual([DISCARDED]);

      await messages.tap(UNDO);
      expect(kept.get()?.entry.uuid).toBe(uuid);
      expect(messages.texts).toEqual(['BREW_LEAVE.DRAFT_BACK']);
      expect(files.deleted).toEqual([]);
    });

    it('can still come back with its shot, too', async () => {
      form.session.load(shotOf({ measured: { beverage: 36.2 } }));
      const { messages } = form;
      const kept = TestBed.inject(KeptDraft);
      await beginAnew();

      await closeForm();
      await destroyForm();
      await messages.tap(UNDO);

      expect(kept.get()?.undo?.shot?.measured.beverage).toBe(36.2);
    });

    it('makes room for the draft that is kept then', async () => {
      addPhoto('photos/1.jpg');
      const { files, messages, questions } = form;
      const kept = TestBed.inject(KeptDraft);
      await beginAnew();
      enterNote('for guests');
      const { uuid } = form.brew.entry();

      await closeForm();
      await questions.answer('Keep draft');
      await destroyForm();

      expect(kept.get()?.entry.uuid).toBe(uuid);
      expect(messages.texts).toEqual([
        'BREW_LEAVE.DRAFT_KEPT · BREW_LEAVE.DISCARD',
      ]);
      expect(files.deleted).toEqual(['photos/1.jpg']);
    });
  });
});
