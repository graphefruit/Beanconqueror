import { signal, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import type { IBrew } from '../../../../interfaces/brew/iBrew';
import { UIImage } from '../../../../services/uiImage';
import {
  brewAt,
  kitchen,
  NEW,
  open,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import type { KeptEntry } from '../../../../stores/brews/brew-entry-open-rules';
import { BREW_SAVED } from '../../../../stores/brews/brew-follow-ups';
import type { TypedField } from '../../../../stores/brews/field-text-rules';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { sourcesWith } from '../../../../test-utils/sources-with';
import { shotOf } from '../../../../test-utils/stand-in-session';
import { tap } from '../../../../test-utils/tap';
import { AutomaticSave } from '../automatic-save';
import { BrewDrafts } from '../brew-drafts';
import { BrewFormActions } from '../brew-form-actions';
import { BrewFormSave } from '../brew-form-save';
import { BrewLeaving } from '../brew-leaving';
import { BrewNewPage } from '../brew-new.page';
import { BrewStoredPage } from '../brew-stored.page';
import { KeptDraft } from '../kept-draft';
import { LiveLayer } from '../live-layer';
import { OpenedForm } from './opened-form';

type Page = BrewNewPage | BrewStoredPage;

const STORED = {
  ...brewAt(50, {
    bean: 'kenya',
    method_of_preparation: 'espresso',
    mill: 'niche',
    grind_weight: 18,
    brew_time: 28,
    brew_beverage_quantity: 36.4,
  }),
  attachments: ['photos/stored.jpg'],
} as unknown as IBrew;

const KEEP = 'Leave this brew?';
const RECORDING = 'Still recording';
const UNSAVED = 'Brew not saved yet';
const CHANGES = 'Discard changes?';
const KEPT = 'BREW_LEAVE.DRAFT_KEPT · BREW_LEAVE.DISCARD';
const DISCARDED = 'BREW_LEAVE.DRAFT_DISCARDED · TOAST_UNDO_BUTTON';
const UNDO = 'TOAST_UNDO_BUTTON';

describe('leaving the form of a brew', () => {
  let form: OpenedForm<Page>;

  beforeEach(() => runFramesAtOnce());

  afterEach(() => form.close());

  const openPage = async (
    page: Type<Page>,
    inputs: Record<string, unknown> = {},
    draft?: KeptEntry,
  ) => {
    form = new OpenedForm<Page>(
      page,
      inputs,
      kitchen({ brews: [...kitchen().brews, { ...STORED }] }),
    );
    if (draft) {
      TestBed.inject(KeptDraft).keep(draft);
    }
    await form.filled();
  };
  const openNew = (draft?: KeptEntry, inputs = {}) =>
    openPage(BrewNewPage, inputs, draft);
  const openStored = () => openPage(BrewStoredPage, { brew: STORED });
  /** Somebody taps "+" once more, some time later. */
  const openAgain = async () => {
    const draft = waiting();
    form.close();
    TestBed.resetTestingModule();
    await openNew(draft);
  };

  const until = async (isSo: () => boolean) => {
    for (let i = 0; i < 100 && !isSo(); i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      await form.drawn();
    }
    expect(isSo()).toBeTrue();
  };

  const waiting = () => TestBed.inject(KeptDraft).get();
  const noteOf = (draft = waiting()) => draft?.entry.draft.values.note;
  const enter = (field: TypedField, text: string) =>
    form.get(BrewFormActions).run({ do: 'enter', field, text });
  /** A field of the paper that somebody still types in. */
  const typing = (field: TypedField, text: string) => {
    const input = document.createElement('input');
    const actions = form.get(BrewFormActions);
    input.addEventListener('blur', () =>
      actions.run({ do: 'enter', field, text: input.value }),
    );
    form.find('ion-content').append(input);
    input.value = text;
    input.focus();
    return input;
  };
  const addPhoto = (path: string) => {
    const { photos } = form.brew.entry();
    photos.attachments.push(path);
    TestBed.inject(UIImage).photoAdded(photos, path);
    form.get(BrewFormActions).run({ do: 'photos' });
  };
  const recorded = shotOf({ measured: { beverage: 36.2 } });

  const heard = () => new Promise((resolve) => setTimeout(resolve));
  const WAYS = {
    '✕': async () => {
      tap(form.find('app-form-head'), 'Close');
      await heard();
    },
    'back or Escape': async () => {
      await form.modal.goBack();
      await heard();
    },
    'a swipe': async () => {
      await form.modal.goBack('gesture');
      await heard();
    },
  };
  const leave = WAYS['✕'];

  /** Another brew that waits since this morning. */
  const draftOf = (note: string): KeptEntry => {
    const opened = open(NEW, undefined, { uuid: note });
    const { draft } = opened.entry;
    const values = { ...draft.values, note };
    return {
      ...opened,
      entry: { ...opened.entry, draft: { ...draft, values } },
      at: new Date().setHours(0, 5, 0, 0) / 1000,
    };
  };

  describe('asks what is to become of it, or closes', () => {
    const CASES: readonly {
      readonly brew: string;
      readonly page?: 'stored';
      readonly given?: () => unknown;
      readonly asks?: string;
    }[] = [
      { brew: 'a new one, untouched' },
      {
        brew: 'a new one with a note that is still typed',
        given: () => typing('note', 'for guests'),
        asks: KEEP,
      },
      {
        brew: 'a new one with only 4:00 typed',
        given: () => enter('brew_time', '400'),
        asks: KEEP,
      },
      {
        brew: 'a new one with a photo',
        given: () => addPhoto('photos/1.jpg'),
        asks: KEEP,
      },
      {
        brew: 'a new one that was reset, with an undo open',
        given: () => {
          form.session.load(recorded);
          form.session.reset();
        },
        asks: KEEP,
      },
      {
        brew: 'one that waits for the scale, untouched',
        given: () => form.session.wait('scale'),
      },
      {
        brew: 'one that waits for the machine while the clock counts',
        given: () => {
          form.session.wait('machine');
          form.session.clock.set({ seconds: 5, milliseconds: 0 });
        },
      },
      {
        brew: 'one that waits, with a dose typed',
        given: () => {
          enter('grind_weight', '19');
          form.session.wait('scale');
        },
        asks: KEEP,
      },
      {
        brew: 'one that starts, untouched',
        given: () => form.session.state.set({ phase: 'starting' }),
      },
      {
        brew: 'one that runs',
        given: () => form.session.start(),
        asks: RECORDING,
      },
      {
        brew: 'one that is over',
        given: () => form.brews({ beverage: 36.2 }),
        asks: UNSAVED,
      },
      { brew: 'a stored one, unchanged', page: 'stored' },
      {
        brew: 'a stored one with a note that is still typed',
        page: 'stored',
        given: () => typing('note', 'sweet'),
        asks: CHANGES,
      },
      {
        brew: 'a stored one whose shot was thrown away',
        page: 'stored',
        given: () => form.session.reset(),
        asks: CHANGES,
      },
      {
        brew: 'a stored one that is recorded anew',
        page: 'stored',
        given: () => {
          form.session.reset();
          form.session.start();
        },
        asks: RECORDING,
      },
    ];

    for (const { brew, page, given, asks } of CASES) {
      for (const [way, go] of Object.entries(WAYS)) {
        it(`${brew}, by ${way}`, async () => {
          await (page ? openStored() : openNew());
          await given?.();
          await form.drawn();
          const messages = form.messages.texts;

          await go();

          expect(form.questions.title).toBe(asks);
          expect(form.closed).toBe(asks ? 0 : 1);
          expect(waiting()).toBeUndefined();
          expect(form.messages.texts).toEqual(messages);
        });
      }
    }
  });

  describe('with a draft', () => {
    it('that is kept, "+" goes on where it was left', async () => {
      await openNew();
      enter('grind_weight', '19');
      typing('note', 'for guests');
      await leave();

      await form.questions.answer('Keep draft');

      expect(form.closed).toBe(1);
      expect(form.messages.texts).toEqual([KEPT]);
      await openAgain();
      const { values } = form.brew.entry().draft;
      expect([values.grind_weight, values.note]).toEqual([19, 'for guests']);
      expect(form.find('app-form-head').textContent).toContain('Draft from');
    });

    it('that has only 4:00, "+" goes on with that', async () => {
      await openNew();
      enter('brew_time', '400');
      await leave();
      await form.questions.answer('Keep draft');

      await openAgain();

      expect(form.session.clock.now().seconds).toBe(240);
      expect(form.brew.shown().values.brew_time).toBe(240);
    });

    it('that was reset, "+" can still bring its shot back', async () => {
      await openNew();
      form.session.load(recorded);
      form.session.reset();
      await leave();
      await form.questions.answer('Keep draft');

      await openAgain();

      expect(form.brew.undos().reset?.shot).toEqual(recorded);
    });

    describe('that is made of a wait for the machine', () => {
      let press: jasmine.Spy;

      beforeEach(async () => {
        await openNew();
        const { session } = form;
        // As the session does it.
        press = spyOn(session, 'press').and.callFake((action) => {
          if (action === 'stopWaiting') {
            session.reset();
          }
        });
        enter('note', 'for guests');
        enter('brew_time', '400');
        session.wait('machine');
        session.clock.set({ seconds: 5, milliseconds: 0 });
        await leave();
      });

      const expectNoTime = () => {
        expect(noteOf()).toBe('for guests');
        expect(waiting()?.time).toBeUndefined();
        expect(waiting()?.entry.draft.values.brew_time).toBe(0);
      };

      it('has nothing of its clock', async () => {
        await form.questions.answer('Keep draft');

        expect(press).toHaveBeenCalledOnceWith('stopWaiting');
        expectNoTime();
      });

      it('has nothing of it either once it was discarded and is back', async () => {
        await form.questions.answer('Discard');
        await form.messages.tap(UNDO);

        expect(press).toHaveBeenCalledOnceWith('stopWaiting');
        expectNoTime();
      });
    });

    it('as it was taken up closes without a question and waits on', async () => {
      const draft = draftOf('this morning');
      await openNew(draft);

      await leave();

      expect(form.questions.title).toBeUndefined();
      expect(form.closed).toBe(1);
      expect(waiting()).toBe(draft);
      expect(form.messages.texts).toEqual([KEPT]);
    });

    it('that "+" goes on with is spoken of no more', async () => {
      form = new OpenedForm<Page>(BrewNewPage);
      TestBed.inject(KeptDraft).keep(draftOf('this morning'));
      void TestBed.inject(BrewDrafts).tellKept();
      expect(form.messages.texts).toEqual([KEPT]);

      await form.filled();

      expect(form.messages.texts).toEqual([]);
      expect(waiting()).toBeDefined();
    });

    it('that is changed is asked for, and is the same one draft', async () => {
      await openNew(draftOf('this morning'));
      enter('note', 'this evening');
      await leave();
      expect(form.questions.title).toBe(KEEP);
      expect(form.questions.text).not.toContain('replaces');

      await form.questions.answer('Keep draft');

      expect(noteOf()).toBe('this evening');
      expect(waiting()?.entry.uuid).toBe('this morning');
    });

    it('that is emptied waits no more, and nobody is asked', async () => {
      await openNew(draftOf('this morning'));
      enter('note', '');

      await leave();

      expect(form.questions.title).toBeUndefined();
      expect(form.closed).toBe(1);
      expect(form.messages.texts).toEqual([]);
      await openAgain();
      expect(form.brew.keptAt()).toBeUndefined();
      expect(form.find('app-form-head').textContent).not.toContain('Draft');
    });

    it('whose only photo is taken off waits no more, for a page either', async () => {
      await openNew();
      addPhoto('photos/1.jpg');
      await leave();
      await form.questions.answer('Keep draft');
      const draft = waiting();
      form.close();
      TestBed.resetTestingModule();
      await openNew(draft);
      form.brew.entry().photos.attachments = [];

      expect(await form.get(BrewLeaving).leaveFor(() => undefined)).toBeTrue();

      expect(waiting()).toBeUndefined();
      expect(form.messages.texts).toEqual([]);
    });

    it('of another brew is named before it goes', async () => {
      const draft = draftOf('this morning');
      await openNew(draft, { bean_preset: { config: { uuid: 'brazil' } } });
      enter('note', 'now');
      await leave();
      expect(form.questions.text).toContain('It replaces the one from');
      expect(form.questions.text).toContain('(kenya)');

      await form.questions.close();
      expect(waiting()).toBe(draft);
      expect(form.closed).toBe(0);

      await leave();
      await form.questions.answer('Keep draft');
      expect(noteOf()).toBe('now');
    });

    it('of another brew waits on when this one is discarded', async () => {
      const draft = draftOf('this morning');
      await openNew(draft, { bean_preset: { config: { uuid: 'brazil' } } });
      enter('note', 'now');
      await leave();

      await form.questions.answer('Discard');

      expect(form.closed).toBe(1);
      expect(waiting()).toBe(draft);
      expect(form.messages.texts).toEqual([]);
    });
  });

  describe('and giving it up', () => {
    it('before the shot can be undone, and "+" goes on with it', async () => {
      await openNew();
      enter('note', 'for guests');
      addPhoto('photos/1.jpg');
      await leave();

      await form.questions.answer('Discard');
      expect(form.closed).toBe(1);
      expect(waiting()).toBeUndefined();
      expect(form.messages.texts).toEqual([DISCARDED]);

      await form.messages.tap(UNDO);
      expect(noteOf()).toBe('for guests');
      expect(form.files.deleted).toEqual([]);
    });

    it('deletes its photos once that is over', async () => {
      await openNew();
      addPhoto('photos/1.jpg');
      await leave();
      await form.questions.answer('Discard');
      expect(form.files.deleted).toEqual([]);

      await form.messages.timeOut();

      expect(form.files.deleted).toEqual(['photos/1.jpg']);
    });

    it('with its shot is for good, also where it was the draft', async () => {
      await openNew(draftOf('this morning'));
      addPhoto('photos/1.jpg');
      form.session.start();
      await leave();

      await form.questions.answer('Discard');

      expect(form.closed).toBe(1);
      expect(waiting()).toBeUndefined();
      expect(form.messages.texts).toEqual([]);
      expect(form.files.deleted).toEqual(['photos/1.jpg']);
    });

    it('of a stored one takes only the photos that are new', async () => {
      await openStored();
      addPhoto('photos/1.jpg');
      await leave();

      await form.questions.answer('Discard');

      expect(form.closed).toBe(1);
      expect(form.files.deleted).toEqual(['photos/1.jpg']);
    });
  });

  describe('that stays open', () => {
    it('leads the focus back to ✕', async () => {
      await openNew();
      typing('note', 'for guests');
      await leave();

      await form.questions.answer('Keep filling in');

      expect(form.closed).toBe(0);
      expect(form.brew.entry().draft.values.note).toBe('for guests');
      expect(document.activeElement).toBe(
        form.find('app-form-head ion-button'),
      );
    });

    it('leads it back to the field that somebody has left with the back key', async () => {
      await openNew();
      const field = typing('note', 'for guests');
      await WAYS['back or Escape']();

      await form.questions.close();

      expect(document.activeElement).toBe(field);
    });

    it('is asked for again the next time', async () => {
      await openNew();
      enter('note', 'for guests');
      await leave();
      await form.questions.close();

      await leave();

      expect(form.questions.title).toBe(KEEP);
    });
  });

  it('leads from the live view to the form first', async () => {
    await openNew();
    form.session.start();
    const live = form.get(LiveLayer);
    live.open();

    await WAYS['back or Escape']();
    expect(live.isOpen()).toBeFalse();
    expect(form.questions.title).toBeUndefined();

    await WAYS['back or Escape']();
    expect(form.questions.title).toBe(RECORDING);
  });

  describe('while something else happens', () => {
    it('asks no more once the brew begins, and then about that', async () => {
      await openNew();
      enter('note', 'for guests');
      await leave();
      expect(form.questions.title).toBe(KEEP);

      form.session.start('scaleWeight');
      await form.drawn();
      await heard();

      expect(form.questions.title).toBeUndefined();
      expect(form.closed).toBe(0);
      expect(document.activeElement).toBe(form.find('app-brew-bar .main'));
      await leave();
      expect(form.questions.title).toBe(RECORDING);
    });

    it('asks no more once the brew is over, and nothing of it is lost', async () => {
      await openNew();
      form.session.start();
      await leave();

      form.session.stop({ stoppedBy: 'weightReached' });
      await form.drawn();
      await heard();

      expect(form.questions.title).toBeUndefined();
      expect(form.closed).toBe(0);
    });

    it('keeps nothing without its shot that came back while it asked', async () => {
      await openNew();
      form.session.load(recorded);
      form.session.reset();
      await leave();

      // "Undo" of the reset, and the answer in the same moment.
      form.session.load(recorded);
      await form.questions.answer('Keep draft');

      expect(form.closed).toBe(0);
      expect(waiting()).toBeUndefined();
    });

    it('goes with the form when that closes itself', async () => {
      await openNew();
      enter('note', 'for guests');
      await leave();

      await form.modal.element.dismiss();
      await heard();

      expect(form.questions.title).toBeUndefined();
      expect(form.closed).toBe(1);
    });

    it('asks nothing while the brew is saved', async () => {
      await openNew();
      enter('note', 'for guests');
      Object.assign(form.get(BrewFormSave), { isSaving: signal(true) });

      await leave();

      expect(form.questions.title).toBeUndefined();
      expect(form.closed).toBe(0);
    });

    it('lets no brew save itself while it asks', async () => {
      await openNew();
      await form.brews({ beverage: 36.2 });
      const stop = spyOn(form.get(AutomaticSave), 'stop');

      await WAYS['back or Escape']();

      expect(stop).toHaveBeenCalled();
    });

    it('leaves the bar of a brew that runs in use', async () => {
      await openNew();
      enter('note', 'for guests');
      await leave();
      expect(form.questions.options.cssClass).not.toContain('bq-sheet--above');
      await form.questions.close();

      form.session.start();
      await leave();

      expect(form.questions.options.cssClass).toContain('bq-sheet--above');
    });
  });

  it('takes a hint away that would lie over the question', async () => {
    await openNew();
    enter('note', 'for guests');
    void form.messages.showNoteToast('shot started');
    await leave();

    expect(form.questions.title).toBe(KEEP);
    expect(form.messages.texts).toEqual([]);
  });

  it('ends the message of the brew before, which would lie over its bar', async () => {
    await openNew();
    void form.messages.showActionToast('saved', 'look', { key: BREW_SAVED });
    form.get(BrewLeaving).begin();

    expect(form.messages.texts).toEqual([]);
  });

  describe('for a page that would open below it', () => {
    let opened: number;
    /** How often the form had closed when the page opened. */
    let closedBy: number | undefined;

    beforeEach(() => {
      opened = 0;
      closedBy = undefined;
    });

    const goOn = () =>
      form.get(BrewLeaving).leaveFor(() => {
        opened++;
        closedBy = form.closed;
      });

    it('closes it first', async () => {
      await openNew();

      expect(await goOn()).toBeTrue();

      expect([opened, closedBy]).toEqual([1, 1]);
      expect(form.messages.texts).toEqual([]);
    });

    it('keeps what was begun without a question, and says so', async () => {
      await openNew();
      typing('note', 'for guests');

      expect(await goOn()).toBeTrue();

      expect(form.questions.title).toBeUndefined();
      expect(noteOf()).toBe('for guests');
      expect([opened, closedBy]).toEqual([1, 1]);
      expect(form.messages.texts).toEqual([KEPT]);
    });

    it('opens it once where somebody taps twice', async () => {
      await openNew();
      enter('note', 'for guests');

      const taps = await Promise.all([goOn(), goOn()]);

      expect(taps).toEqual([true, false]);
      expect([opened, closedBy]).toEqual([1, 1]);
    });

    it('asks where that would replace another draft', async () => {
      await openNew(draftOf('this morning'), {
        bean_preset: { config: { uuid: 'brazil' } },
      });
      enter('note', 'now');

      const leaving = goOn();
      await heard();
      expect(form.questions.text).toContain('It replaces the one from');
      await form.questions.close();

      expect(await leaving).toBeFalse();
      expect(opened).toBe(0);
      expect(noteOf()).toBe('this morning');
    });

    it('asks before a shot or the changes of a stored brew are lost', async () => {
      await openNew();
      await form.brews({ beverage: 36.2 });
      const leaving = goOn();
      await heard();
      expect(form.questions.title).toBe(UNSAVED);
      await form.questions.answer('Discard');
      expect(await leaving).toBeTrue();
      expect(opened).toBe(1);

      form.close();
      TestBed.resetTestingModule();
      await openStored();
      enter('note', 'sweet');
      const staying = goOn();
      await heard();
      expect(form.questions.title).toBe(CHANGES);
      await form.questions.answer('Keep editing');
      expect(await staying).toBeFalse();
      expect(opened).toBe(1);
    });

    it('says of a shot that is left that its machine runs on, as long as that answers', async () => {
      const machine = PreparationDeviceType.SANREMO_YOU;
      for (const machineAway of [false, true]) {
        await openNew();
        form.session.start();
        form.session.sources.set(sourcesWith({ machine, machineAway }));
        tap(form.find('app-form-head'), 'Close');
        await heard();

        expect(form.questions.text.includes('The machine runs on.')).toBe(
          !machineAway,
        );
        await form.questions.answer('Discard');
        if (!machineAway) {
          form.close();
          TestBed.resetTestingModule();
        }
      }
    });

    it('saves a shot or the changes of a stored brew where somebody wants that, and goes on then', async () => {
      for (const way of ['byHand', 'edit']) {
        opened = 0;
        if (way === 'edit') {
          form.close();
          TestBed.resetTestingModule();
          await openStored();
          enter('note', 'sweet');
        } else {
          await openNew();
          await form.brews({ beverage: 36.2 });
        }
        const leaving = goOn();
        await heard();
        await form.questions.answer('Save');
        await leaving;
        await until(() => opened > 0);

        expect(form.stores.tried.map((tried) => tried.way as string)).toEqual([
          way,
        ]);
        expect([opened, closedBy, form.closed]).toEqual([1, 1, 1]);
      }
    });

    it('stays with a brew that could not be saved, and the focus is on "Save"', async () => {
      await openNew();
      await form.brews({ beverage: 36.2 });
      form.stores.writes = () => Promise.resolve(false);
      const leaving = goOn();
      await heard();
      await form.questions.answer('Save');

      expect(await leaving).toBeFalse();
      await until(
        () => document.activeElement?.getAttribute('data-action') === 'save',
      );
      expect(form.stores.tried.length).toBe(1);
      expect([opened, form.closed]).toEqual([0, 0]);
    });

    it('does not leave a brew that is under way', async () => {
      await openNew();
      for (const begin of [
        () => form.session.wait('scale'),
        () => form.session.state.set({ phase: 'starting' }),
        () => form.session.start(),
      ]) {
        begin();
        expect(await goOn()).toBeFalse();
      }

      expect(form.questions.title).toBeUndefined();
      expect([opened, form.closed]).toEqual([0, 0]);
    });

    it('goes on from the live view as well', async () => {
      await openNew();
      form.get(LiveLayer).open();

      expect(await goOn()).toBeTrue();
    });

    it('goes nowhere once somebody has closed the form with ✕ instead', async () => {
      await openNew();
      enter('note', 'for guests');
      await leave();

      expect(await goOn()).toBeFalse();
      await form.questions.answer('Keep draft');

      expect(form.closed).toBe(1);
      expect(opened).toBe(0);
    });
  });
});
