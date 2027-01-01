import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { XeniaDevice } from '../../../../classes/preparationDevice/xenia/xeniaDevice';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import type { IBrew } from '../../../../interfaces/brew/iBrew';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { PHOTO_REFERENCES } from '../../../../services/attachmentManifest/photo-references';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIImage } from '../../../../services/uiImage';
import {
  brewAt,
  espresso,
  kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { marksOf } from '../../../../stores/brews/brew-entry-rules';
import {
  BrewSaveHarness,
  recordedFlow,
} from '../../../../test-utils/brew-save-harness';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  settle,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { NewBrewForm } from '../../../../test-utils/new-brew-form';
import { StandInMachine } from '../../../../test-utils/stand-in-machine';
import { tap } from '../../../../test-utils/tap';
import { BrewEntryEditor } from '../brew-entry-editor';
import { BrewEntryState } from '../brew-entry-state';
import { BrewFormActions } from '../brew-form-actions';
import { BrewFormSave } from '../brew-form-save';
import { BrewNewPage } from '../brew-new.page';
import { BrewStoredPage } from '../brew-stored.page';
import { MACHINE_OF_BREW } from '../form-machine';
import { KeptDraft } from '../kept-draft';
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
  flow_profile: 'brews/stored_flow_profile.json',
} as unknown as IBrew;

const SAVE_IN_HEAD = 'app-form-head app-head-save button';
const SAVE_IN_BAR = 'app-brew-bar [data-action="save"]';

describe('"Save" in the form of a brew', () => {
  let form: OpenedForm<Page>;

  beforeEach(() => runFramesAtOnce());

  afterEach(() => {
    form.close();
    discardPendingTimers();
    uninstallFakeClock();
  });

  const open = async (
    page: Type<Page> = BrewNewPage,
    inputs = {},
    methods = kitchen().methods,
  ) => {
    form = new OpenedForm<Page>(
      page,
      inputs,
      kitchen({ brews: [...kitchen().brews, { ...STORED }], methods }),
    );
    await form.filled();
  };
  const openStored = () => open(BrewStoredPage, { brew: STORED });
  const handed = () => form.stores.tried.at(-1);
  const isInert = () => form.find('app-brew-form').inert;
  /** All that a tap leads to has happened, but for what waits for a clock. */
  const heard = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await form.drawn();
  };
  /** What the form says that it waits for, below its title. */
  const waitsFor = () =>
    ['Reading the machine logs\u00a0…', 'Saving\u00a0…'].find((text) =>
      form.find('app-form-head app-form-line').textContent.includes(text),
    );
  /** The tick stands there for a moment before the form goes. */
  const gone = async () => {
    for (let i = 0; i < 100 && form.closed === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await form.drawn();
  };

  it('hands over the brew as it stands in the form, and closes that', async () => {
    await open();
    form
      .get(BrewFormActions)
      .run({ do: 'enter', field: 'grind_weight', text: '18,5' });

    form.find(SAVE_IN_HEAD).click();
    await gone();

    expect(form.stores.tried.length).toBe(1);
    expect(handed().way).toBe('byHand');
    expect(handed().uuid).toBe(form.brew.entry().uuid);
    expect(handed().brew.grind_weight).toBe(18.5);
    expect(form.closed).toBe(1);
  });

  it('takes a number that is still being typed', async () => {
    await open();
    const dose = form.number('Dose');
    dose.focus();
    dose.value = '19';
    dose.dispatchEvent(new Event('input', { bubbles: true }));

    form.find(SAVE_IN_HEAD).click();
    await heard();

    expect(handed().brew.grind_weight).toBe(19);
  });

  it('takes the time of a clock that still runs', async () => {
    await open();
    installFakeClock();
    form.get(BrewEntryEditor).pressClock('mill_timer', 'start');
    await advance(12_000);

    form.find(SAVE_IN_HEAD).click();
    await advance();

    expect(handed().brew.mill_timer).toBe(12);
  });

  it('ends a brew that still runs, and stores it with its curve and what was measured', async () => {
    await open();
    form.session.start();
    form.session.measured.set({ beverage: 36.2 });
    await form.drawn();

    await form.get(BrewFormSave).save();

    expect(handed().brew.brew_beverage_quantity).toBe(36.2);
    expect(handed().flow).toBeDefined();
    expect(form.session.state().phase).toBe('done');
  });

  for (const [phase, save] of [
    ['before', SAVE_IN_HEAD],
    ['after', SAVE_IN_BAR],
  ]) {
    it(`stores one brew for several taps ${phase} the shot, also before anything is drawn anew`, async () => {
      await open();
      if (phase === 'after') {
        await form.brews({ beverage: 36 });
      }
      const key = form.find(save);

      key.click();
      key.click();
      await gone();
      key.click();
      await heard();

      expect(form.stores.tried.length).toBe(1);
      expect(form.closed).toBe(1);
    });
  }

  it('cannot be used or left while it is stored', async () => {
    await open();
    let store: (isStored: boolean) => void;
    form.stores.writes = () => new Promise((resolve) => (store = resolve));
    expect(isInert()).toBeFalse();

    form.find(SAVE_IN_HEAD).click();
    await heard();
    expect(isInert()).toBeTrue();
    await form.modal.goBack();
    tap(form.find('app-form-head'), 'Close');
    await heard();
    expect([form.closed, form.questions.title]).toEqual([0, undefined]);

    store(true);
    await gone();
    expect(form.closed).toBe(1);
  });

  it('shows a tick on its key for a moment before the form goes', async () => {
    await open();
    installFakeClock();

    form.find(SAVE_IN_HEAD).click();
    await advance(279);
    expect(form.all(`${SAVE_IN_HEAD} ion-icon`).length).toBe(1);
    expect(form.closed).toBe(0);

    await advance(1);
    expect(form.closed).toBe(1);
  });

  it('closes the form at once for somebody who wants less motion', async () => {
    await open();
    installFakeClock();
    form.movesLess.set(true);

    form.find(SAVE_IN_HEAD).click();
    await advance();

    expect(form.closed).toBe(1);
  });

  it('says below the title that it is stored where that takes a while', async () => {
    await open();
    installFakeClock();
    let store: (isStored: boolean) => void;
    form.stores.writes = () => new Promise((resolve) => (store = resolve));

    form.find(SAVE_IN_HEAD).click();
    await advance(999);
    expect(waitsFor()).toBeUndefined();
    await advance(1);
    expect(waitsFor()).toBe('Saving\u00a0…');

    store(false);
    await advance();
    expect(waitsFor()).toBeUndefined();
  });

  describe('where the brew cannot be stored', () => {
    it('gives the form back with all that was entered, and the focus to its key', async () => {
      await open();
      form.get(BrewEntryEditor).type('note', 'sweet');
      form.stores.writes = () => Promise.resolve(false);

      form.find(SAVE_IN_HEAD).click();
      await heard();
      await heard();

      expect(isInert()).toBeFalse();
      expect(form.closed).toBe(0);
      expect(form.brew.entry().draft.values.note).toBe('sweet');
      expect(document.activeElement).toBe(form.find(SAVE_IN_HEAD));
    });

    it('gives the focus to the key in the bar after a shot', async () => {
      await open();
      await form.brews({ beverage: 36 });
      form.stores.writes = () => Promise.resolve(false);

      form.find(SAVE_IN_BAR).click();
      await heard();
      await heard();

      expect(document.activeElement).toBe(form.find(SAVE_IN_BAR));
    });

    it('stores the same brew with the next tap', async () => {
      await open();
      await form.brews({ beverage: 36 });
      form.stores.writes = () => Promise.resolve(false);
      form.find(SAVE_IN_BAR).click();
      await heard();
      form.stores.writes = () => Promise.resolve(true);

      form.find(SAVE_IN_BAR).click();
      await gone();

      const [first, second] = form.stores.tried;
      expect(second.uuid).toBe(first.uuid);
      expect(second.brew).toEqual(first.brew);
      expect(form.closed).toBe(1);
    });
  });

  it('stores nothing once the form is left', async () => {
    await open();
    await form.brews({ beverage: 36 });
    tap(form.find('app-form-head'), 'Close');
    await heard();
    await form.questions.answer('Discard');
    expect(form.closed).toBe(1);

    // The form is still sliding away.
    form.find(SAVE_IN_BAR).click();
    await heard();

    expect(form.stores.tried).toEqual([]);
  });

  describe('of a stored brew', () => {
    beforeEach(openStored);

    it('stores it in its place, with the path of the curve that it was opened with', async () => {
      form.session.reset();
      await form.brews({ beverage: 34 });

      form.find(SAVE_IN_BAR).click();
      await gone();

      expect(handed().way).toBe('edit');
      expect(handed().formerGraph).toBe('brews/stored_flow_profile.json');
      expect(handed().brew.config.uuid).toBe('at 50');
      expect(handed().brew.flow_profile).toBeFalsy();
      expect(handed().brew.brew_beverage_quantity).toBe(34);
    });

    it('hands over whose photos the form has changed', async () => {
      form.find(SAVE_IN_BAR).click();
      await gone();

      expect(handed().photos).toBe(form.brew.entry().photos);
    });
  });

  describe('reads the log', () => {
    const LOG = ['shot'];
    const { METICULOUS, NONE, XENIA } = PreparationDeviceType;
    let answer: Promise<unknown>;
    const xenia = (isWanted: boolean) =>
      Object.assign(Object.create(XeniaDevice.prototype) as XeniaDevice, {
        getSaveLogfilesFromMachine: () => isWanted,
        getLogs: () => answer,
      });

    beforeEach(() => (answer = Promise.resolve(LOG)));

    /** Saves a brew whose method has a machine of the type `madeAt` while this one is at hand. */
    const saveAt = async (
      type: PreparationDeviceType,
      driver: XeniaDevice | undefined,
      madeAt = type,
      isStored = Promise.resolve(true),
    ) => {
      const machine = new StandInMachine();
      machine.answers(type);
      machine.connection.update((now) => ({ ...now, driver }));
      TestBed.overrideProvider(MACHINE_OF_BREW, { useValue: machine });
      const connected = { connectedPreparationDevice: { type: madeAt } };
      await open(BrewNewPage, {}, [espresso(connected as object)]);
      form.stores.writes = () => isStored;
      installFakeClock();
      form.find(SAVE_IN_HEAD).click();
      await advance();
      return handed().readMachineLog;
    };

    it('of a Xenia whose user wants it in the note', async () => {
      const readLog = await saveAt(XENIA, xenia(true));

      expect(await readLog()).toBe(LOG);
    });

    const OTHERS: readonly [string, ...Parameters<typeof saveAt>][] = [
      ['that is not to tell it', XENIA, xenia(false)],
      ['that has not answered yet', XENIA, undefined],
      ['of another kind', METICULOUS, xenia(true)],
      ['that the brew was not made at', XENIA, xenia(true), NONE],
    ];
    for (const [machine, ...at] of OTHERS) {
      it(`of no machine ${machine}`, async () => {
        expect(await saveAt(...at)).toBeUndefined();
      });
    }

    it('and says so below the title once that takes some time, and then that it is stored', async () => {
      const never = new Promise<boolean>(() => undefined);
      const readLog = await saveAt(XENIA, xenia(true), XENIA, never);
      const said: string[] = [];
      spyOn(form.get(Announcer), 'announce').and.callFake(
        (text) => said.push(text) > 0,
      );
      let tell: (log: unknown) => void;
      answer = new Promise((resolve) => (tell = resolve));

      const reading = readLog();
      await advance(499);
      expect(waitsFor()).toBeUndefined();
      await advance(1);
      expect(waitsFor()).toBe('Reading the machine logs\u00a0…');
      await advance(3000);
      expect(waitsFor()).toBe('Reading the machine logs\u00a0…');

      tell(LOG);
      expect(await settle(reading)).toBe(LOG);
      await advance();
      expect(waitsFor()).toBe('Saving\u00a0…');
      expect(said).toEqual([
        'Reading the machine logs\u00a0…',
        'Saving\u00a0…',
      ]);
    });
  });

  it('says nothing more of a log that has not come within five seconds', async () => {
    const machine = new StandInMachine();
    machine.answers(PreparationDeviceType.XENIA);
    const driver = Object.assign(
      Object.create(XeniaDevice.prototype) as XeniaDevice,
      {
        getSaveLogfilesFromMachine: () => true,
        getLogs: () => new Promise(() => undefined),
      },
    );
    machine.connection.update((now) => ({ ...now, driver }));
    TestBed.overrideProvider(MACHINE_OF_BREW, { useValue: machine });
    const connected = {
      connectedPreparationDevice: { type: PreparationDeviceType.XENIA },
    };
    await open(BrewNewPage, {}, [espresso(connected as object)]);
    form.stores.writes = () => new Promise(() => undefined);
    installFakeClock();
    form.find(SAVE_IN_HEAD).click();
    await advance();

    handed()
      .readMachineLog()
      .catch(() => undefined);
    await advance(4999);
    expect(waitsFor()).toBe('Reading the machine logs\u00a0…');
    await advance(1);
    await advance();
    expect(waitsFor()).toBe('Saving\u00a0…');
  });

  describe('leaves behind', () => {
    /** Saves the brew while this one waits for the next "+". */
    const saveBeside = async (uuid: (now: string) => string) => {
      await open();
      const draft = TestBed.inject(KeptDraft);
      const { entry, ...kept } = form.brew.kept(1);
      draft.keep({ ...kept, entry: { ...entry, uuid: uuid(entry.uuid) } });
      form.find(SAVE_IN_HEAD).click();
      await gone();
      return draft.get()?.entry.uuid;
    };

    it('no draft of the brew itself', async () => {
      expect(await saveBeside((uuid) => uuid)).toBeUndefined();
    });

    it('the draft of another one', async () => {
      expect(await saveBeside(() => 'another brew')).toBe('another brew');
    });
  });
});

/** With the storages, files and follow-ups of the app. */
describe('A brew of the new form that is stored', () => {
  let world: BrewSaveHarness;

  beforeEach(() => (world = new BrewSaveHarness(NewBrewForm)));

  afterEach(() => world.close());

  it('has the curve that a link has brought as its reference, once it has one of its own', async () => {
    await world.start();
    await world.openNew('link');
    world.record(recordedFlow(36));

    await world.save();

    const brew = world.brews()[1];
    expect(brew.reference_flow_profile).toEqual({
      type: REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH,
      uuid: brew.config.uuid,
    });
    expect(world.disk.files.size).toBe(2);
  });

  describe('with photos', () => {
    const REMOVED = 'photos/removed.jpg';
    const ADDED = 'photos/added.jpg';

    beforeEach(async () => {
      world.lastBrewHas({ attachments: [REMOVED] });
      await world.start([
        UIImage,
        { provide: UIFileHelper, useValue: world.disk },
        {
          provide: PHOTO_REFERENCES,
          useValue: {
            isReferenced: (path: string) =>
              world
                .brews()
                .some(({ attachments }) => attachments.includes(path)),
          },
        },
      ]);
      await world.openEdit();
      world.disk.files.set(REMOVED, 'a picture');
      world.disk.files.set(ADDED, 'another picture');
    });

    /** As the field of the photos does it: in place, and it says so. */
    const changePhotos = () => {
      const { photos } = world.get(BrewEntryState).entry();
      const images = TestBed.inject(UIImage);
      photos.attachments = [ADDED];
      images.removePhotoOnSave(photos, REMOVED);
      images.photoAdded(photos, ADDED);
      world.get(BrewEntryEditor).photosChanged();
    };

    it('has the file of one that was taken off no more, and that of a new one', async () => {
      changePhotos();

      await world.save();

      expect(world.brews()[0].attachments).toEqual([ADDED]);
      expect([...world.disk.files.keys()]).toEqual([ADDED]);
    });

    it('keeps both files as long as it could not be stored', async () => {
      changePhotos();
      world.db.failingWrites.add('BREWS');

      await world.save();

      expect(world.brews()[0].attachments).toEqual([REMOVED]);
      expect([...world.disk.files.keys()]).toEqual([REMOVED, ADDED]);
    });
  });

  it('is told of over the list, once the form is gone', async () => {
    await world.start();
    await world.openNew();
    world.disk.refuses = () => true;
    const saving = world.save();
    await advance(200);
    expect([world.brews().length, world.formClosed()]).toEqual([2, false]);
    expect(world.followUps().toasts).toEqual([]);
    expect(world.followUps().machine.length).toBe(1);

    await settle(saving);

    expect(world.formClosed()).toBeTrue();
    // The package of one of its beans is empty now, and the question about that says enough.
    expect(world.followUps().asked).toEqual(['Kenya']);
    expect(world.followUps().toasts).toEqual([]);
  });

  describe('with its marks', () => {
    const mark = (as: 'favourite' | 'best', isOn = true) =>
      world.get(BrewEntryEditor).mark(as, isOn);
    const marks = () => marksOf(world.get(BrewEntryState).entry());

    it('takes that of the best brew from the one before of its bean, with one write', async () => {
      world.settings.best_brew = true;
      world.lastBrewHas({ best_brew: true });
      await world.start();
      await world.openNew();
      mark('best');
      mark('favourite');
      const writes = world.db.writes('BREWS');

      await world.save();

      expect(world.db.writes('BREWS')).toBe(writes + 1);
      expect(
        world.brews().map(({ best_brew, favourite }) => [best_brew, favourite]),
      ).toEqual([
        [false, false],
        [true, true],
      ]);
    });

    it('keeps them as long as it could not be stored, and the one before keeps its own', async () => {
      world.settings.best_brew = true;
      world.lastBrewHas({ best_brew: true });
      await world.start();
      await world.openNew();
      mark('best');
      mark('favourite');
      world.db.failingWrites.add('BREWS');

      await world.save();

      expect(marks()).toEqual({ favourite: true, best: true });
      expect(world.brews().map(({ best_brew }) => best_brew)).toEqual([true]);
    });

    it('shows and changes those of a stored brew', async () => {
      world.settings.best_brew = true;
      world.lastBrewHas({ best_brew: true, favourite: true });
      await world.start();
      await world.openEdit();
      expect(marks()).toEqual({ favourite: true, best: true });

      mark('favourite', false);
      await world.save();

      const [brew] = world.brews();
      expect([brew.best_brew, brew.favourite]).toEqual([true, false]);
    });
  });

  it('says that its curve could not be kept, over the list as well', async () => {
    await world.start();
    await world.openNew();
    world.record();
    world.disk.refuses = () => true;

    await world.save();

    expect(world.brews().length).toBe(2);
    expect(world.formClosed()).toBeTrue();
    expect(world.followUps().messages).toEqual(['BREW_GRAPH_NOT_SAVED']);
  });
});
