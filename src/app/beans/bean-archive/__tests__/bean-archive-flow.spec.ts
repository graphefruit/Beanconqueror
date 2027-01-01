import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UILog } from '../../../../services/uiLog';
import { UIStorage } from '../../../../services/uiStorage';
import { UIToast } from '../../../../services/uiToast';
import { ArchivedValues } from '../../../../stores/beans/bean-archive-rules';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { PackGroupStore } from '../../../../stores/beans/pack-group.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BeanArchiveFlow } from '../bean-archive-flow';
import {
  BeanArchiveSheetComponent,
  BeanArchiveSheetProps,
} from '../bean-archive-sheet.component';

const bean = {
  name: 'Kiambu AA',
  weight: 250,
  rating: 0,
  note: '',
  config: { uuid: 'k' },
} as unknown as DeepReadonly<IBean>;

describe('BeanArchiveFlow', () => {
  let commands: Record<
    'archive' | 'undoArchive' | 'unarchive' | 'finish' | 'saveEdit',
    jasmine.Spy
  >;
  let toast: Record<'showUndoToast' | 'announceUndone', jasmine.Spy>;
  let alert: Record<'showMessage', jasmine.Spy>;
  let track: jasmine.Spy;
  let settings: Settings;
  let ask: jasmine.Spy;
  let flow: BeanArchiveFlow;
  /** What the sheet was opened with. */
  let shown: () => BeanArchiveSheetProps;
  let stored: unknown;
  let storage: { get: jasmine.Spy; set: jasmine.Spy };
  let inStock: Map<string, { finished: boolean; roastingDate?: string }>;
  /** The bags that share a card with others. */
  let groupOf: Map<string, string>;

  beforeEach(() => {
    commands = {
      archive: jasmine.createSpy('archive'),
      undoArchive: jasmine.createSpy('undoArchive'),
      unarchive: jasmine.createSpy('unarchive'),
      finish: jasmine.createSpy('finish'),
      saveEdit: jasmine.createSpy('saveEdit'),
    };
    commands.archive.and.resolveTo(true);
    commands.undoArchive.and.resolveTo(true);
    commands.unarchive.and.resolveTo(true);
    commands.finish.and.resolveTo(true);
    commands.saveEdit.and.resolveTo(true);
    toast = {
      showUndoToast: jasmine.createSpy('showUndoToast'),
      announceUndone: jasmine.createSpy('announceUndone'),
    };
    toast.showUndoToast.and.resolveTo(false);
    alert = { showMessage: jasmine.createSpy('showMessage') };
    alert.showMessage.and.resolveTo();
    track = jasmine.createSpy('trackEvent');
    settings = new Settings();
    stored = null;
    groupOf = new Map();
    inStock = new Map([
      ['k', { finished: false }],
      ['old', { finished: true }],
    ]);
    storage = {
      get: jasmine.createSpy('get').and.callFake(() => Promise.resolve(stored)),
      set: jasmine.createSpy('set').and.callFake((_key: string, value) => {
        stored = value;
        return Promise.resolve(true);
      }),
    };
    // Rated 4 and 2 of the 5 brew scale, one unrated; one of another bean.
    const brews = [
      { bean: 'k', rating: 4 },
      { bean: 'k', rating: 2 },
      { bean: 'k', rating: 0 },
      { bean: 'x', rating: 1 },
    ];
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        { provide: BeanCommands, useValue: commands },
        { provide: UIToast, useValue: toast },
        { provide: UIAlert, useValue: alert },
        { provide: UIAnalytics, useValue: { trackEvent: track } },
        { provide: UILog, useValue: { error: jasmine.createSpy('error') } },
        { provide: UIBrewStorage, useValue: { getRawEntries: () => brews } },
        { provide: SettingsStore, useValue: { settings: signal(settings) } },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: ModalController, useValue: {} },
        { provide: UIStorage, useValue: storage },
        {
          provide: BeanStore,
          useValue: { byUuid: () => inStock },
        },
        { provide: PackGroupStore, useValue: { groupOf: () => groupOf } },
      ],
    });
    // The sheet stores what is chosen and closes with it.
    ask = spyOn(BeanArchiveSheetComponent, 'ask').and.callFake(
      async (_modal, _translate, _tablet, props) => {
        const values: ArchivedValues = { rating: 4, note: 'Sweet' };
        return (await props.save(values)) ? values : undefined;
      },
    );
    shown = () => ask.calls.mostRecent().args[3] as BeanArchiveSheetProps;
    flow = TestBed.inject(BeanArchiveFlow);
  });

  it('asks rating and note with what stays and a suggestion, stores both and offers Undo', async () => {
    toast.showUndoToast.and.resolveTo(true);

    expect(await flow.archive(bean)).toBeTrue();
    await new Promise((done) => setTimeout(done));

    expect(track).toHaveBeenCalledOnceWith('BEAN', 'ARCHIVE');
    expect(shown()).toEqual(
      jasmine.objectContaining({
        name: 'Kiambu AA',
        brews: 3,
        rated: 2,
        asks: { rating: true, note: true },
        rating: { value: 3, max: 5, step: 1, stars: true },
        note: '',
      }),
    );
    expect(commands.archive).toHaveBeenCalledOnceWith('k', 4, 'Sweet');
    expect(toast.showUndoToast).toHaveBeenCalledOnceWith('BEAN_ARCHIVED_UNDO', {
      name: 'Kiambu AA',
    });
    // Undo takes rating and note back with the archive mark.
    expect(commands.undoArchive).toHaveBeenCalledOnceWith([
      {
        uuid: 'k',
        name: 'Kiambu AA',
        before: { rating: 0, note: '' },
        after: { rating: 4, note: 'Sweet' },
      },
    ]);
    expect(toast.announceUndone).toHaveBeenCalledTimes(1);
  });

  it('suggests nothing for a rated bean and shows its rating and note', async () => {
    await flow.archive({ ...bean, rating: 2, note: 'Old' });

    expect(shown().rated).toBe(0);
    expect(shown().rating.value).toBe(2);
    expect(shown().note).toBe('Old');
  });

  it('reads a rating stored as text and a note that is missing', async () => {
    await flow.archive({
      ...bean,
      rating: '3' as unknown as number,
      note: undefined,
    });

    expect(shown().rating.value).toBe(3);
    expect(shown().note).toBe('');
  });

  it('archives nothing and offers nothing when the sheet is closed', async () => {
    ask.and.resolveTo(undefined);

    expect(await flow.archive(bean)).toBeFalse();
    expect(commands.archive).not.toHaveBeenCalled();
    expect(toast.showUndoToast).not.toHaveBeenCalled();
  });

  it('keeps the sheet open without a message of success when storing fails', async () => {
    commands.archive.and.resolveTo(false);

    expect(await flow.archive(bean)).toBeFalse();
    expect(alert.showMessage).toHaveBeenCalledTimes(1);
    expect(toast.showUndoToast).not.toHaveBeenCalled();
  });

  it('reports a write that throws like one that failed', async () => {
    commands.archive.and.rejectWith(new Error('disk full'));

    expect(await flow.archive(bean)).toBeFalse();
    expect(alert.showMessage).toHaveBeenCalledTimes(1);
  });

  it('archives at once with Undo when the bean form shows neither rating nor note', async () => {
    settings.bean_manage_parameters.rating = false;
    settings.bean_manage_parameters.note = false;

    expect(await flow.archive({ ...bean, rating: 3, note: 'Kept' })).toBeTrue();

    expect(ask).not.toHaveBeenCalled();
    expect(commands.archive).toHaveBeenCalledOnceWith('k', 3, 'Kept');
    expect(toast.showUndoToast).toHaveBeenCalledTimes(1);
  });

  it('says in the sheet that all of the bag was frozen, and archives at once without fields to ask', async () => {
    expect(await flow.archive(bean, { frozen: true })).toBeTrue();
    expect(shown().frozen).toBeTrue();
    expect(shown().left).toBeUndefined();

    ask.calls.reset();
    settings.bean_manage_parameters.rating = false;
    settings.bean_manage_parameters.note = false;
    expect(await flow.archive(bean, { frozen: true })).toBeTrue();
    expect(ask).not.toHaveBeenCalled();
    expect(commands.archive).toHaveBeenCalledTimes(2);
  });

  it('asks only the note when the rating is hidden, keeping the stored rating', async () => {
    settings.bean_manage_parameters.rating = false;

    await flow.archive({ ...bean, rating: 0 });

    expect(shown().asks).toEqual({ rating: false, note: true });
    expect(shown().rated).toBe(0);
    expect(shown().rating.value).toBe(0);
  });

  it('takes a bean back with Undo, which archives it again', async () => {
    toast.showUndoToast.and.resolveTo(true);

    expect(await flow.unarchive(bean)).toBeTrue();
    await new Promise((done) => setTimeout(done));

    expect(track).toHaveBeenCalledOnceWith('BEAN', 'UNARCHIVE');
    expect(commands.unarchive).toHaveBeenCalledOnceWith('k');
    expect(toast.showUndoToast).toHaveBeenCalledOnceWith(
      'BEAN_UNARCHIVED_UNDO',
      { name: 'Kiambu AA' },
    );
    expect(commands.finish).toHaveBeenCalledOnceWith('k');
  });

  it('says so and keeps the bean archived when taking it back fails', async () => {
    commands.unarchive.and.resolveTo(false);

    expect(await flow.unarchive(bean)).toBeFalse();
    expect(alert.showMessage).toHaveBeenCalledTimes(1);
    expect(toast.showUndoToast).not.toHaveBeenCalled();
  });

  describe('after a brew emptied the bag', () => {
    it('opens the sheet with the grams left, also without fields to ask, and forgets the bean once archived', async () => {
      settings.bean_manage_parameters.rating = false;
      settings.bean_manage_parameters.note = false;
      stored = { old: 100 };

      await flow.archiveEmptied([{ bean, left: 4 }]);

      expect(shown().left).toBe(4);
      expect(commands.archive).toHaveBeenCalledTimes(1);
      expect(storage.set).toHaveBeenCalledOnceWith('ASKED_EMPTY_BEANS', {});
    });

    it('remembers a closed sheet and asks again only at another weight', async () => {
      ask.and.resolveTo(undefined);

      await flow.archiveEmptied([{ bean, left: 4 }]);
      expect(stored).toEqual({ k: 250 });
      await flow.archiveEmptied([{ bean, left: 2 }]);
      expect(ask).toHaveBeenCalledTimes(1);

      await flow.archiveEmptied([{ bean: { ...bean, weight: 500 }, left: 3 }]);
      expect(ask).toHaveBeenCalledTimes(2);
      expect(stored).toEqual({ k: 500 });
    });

    it('still asks when the list cannot be read, and keeps going when it cannot be stored', async () => {
      storage.get.and.rejectWith(new Error('locked'));
      storage.set.and.rejectWith(new Error('locked'));
      ask.and.resolveTo(undefined);

      await flow.archiveEmptied([{ bean, left: 4 }]);
      expect(ask).toHaveBeenCalledTimes(1);
    });

    describe('of several beans', () => {
      const other = {
        ...bean,
        name: 'Guji',
        weight: 60,
        rating: 3,
        config: { uuid: 'g' },
      } as typeof bean;
      const bags = [
        { bean, left: 3 },
        { bean: other, left: 1.5 },
      ];
      /** What the sheets were opened with, and how each is answered. */
      let sheets: { props: BeanArchiveSheetProps; close: () => void }[];
      let archives: boolean;

      beforeEach(() => {
        inStock.set('g', { finished: false });
        sheets = [];
        archives = true;
        ask.and.callFake(async (_modal, _translate, _tablet, props) => {
          await new Promise<void>((close) => sheets.push({ props, close }));
          const values = { rating: 4, note: 'Sweet' };
          return archives && (await props.save(values)) ? values : undefined;
        });
      });

      /** The sheet that is open now is closed; the next one can have come then. */
      const close = async () => {
        sheets.at(-1).close();
        await new Promise((done) => setTimeout(done));
      };
      const asked = () =>
        sheets.map(({ props: { name, left, place } }) => [name, left, place]);

      for (const keeps of [true, false]) {
        it(`asks one after the other, each by its name and with its own rest, ${keeps ? 'as in the form of a brew' : 'as in the list of the beans'}`, async () => {
          const [first, second] = keeps
            ? [
                { at: 1, of: 2 },
                { at: 2, of: 2 },
              ]
            : [];
          const done = flow.archiveEmptied(bags, keeps);
          await new Promise((next) => setTimeout(next));
          expect(asked()).toEqual([['Kiambu AA', 3, first]]);

          await close();
          expect(asked()).toEqual([
            ['Kiambu AA', 3, first],
            ['Guji', 1.5, second],
          ]);
          await close();
          await done;

          expect(sheets.map(({ props }) => props.keeps)).toEqual([
            keeps,
            keeps,
          ]);
          expect(commands.archive.calls.allArgs()).toEqual([
            ['k', 4, 'Sweet'],
            ['g', 4, 'Sweet'],
          ]);
        });
      }

      it('asks the next one also where a sheet was closed, and none of them again', async () => {
        archives = false;
        const done = flow.archiveEmptied(bags, true);
        await new Promise((next) => setTimeout(next));
        await close();
        await close();
        await done;
        expect(asked().map(([name]) => name)).toEqual(['Kiambu AA', 'Guji']);
        expect(stored).toEqual({ k: 250, g: 60 });
        expect(toast.showUndoToast).not.toHaveBeenCalled();

        await flow.archiveEmptied(bags, true);
        expect(sheets.length).toBe(2);
      });

      it('counts only those that it really asks about, and one alone not at all', async () => {
        const third = { ...other, name: 'Sidamo', config: { uuid: 's' } };
        const all = [...bags, { bean: third as typeof bean, left: 0 }];
        stored = { k: 250 };
        archives = false;
        let done = flow.archiveEmptied(all, true);
        await new Promise((next) => setTimeout(next));
        await close();
        await close();
        await done;
        expect(asked()).toEqual([
          ['Guji', 1.5, { at: 1, of: 2 }],
          ['Sidamo', 0, { at: 2, of: 2 }],
        ]);

        stored = { k: 250, s: 60 };
        done = flow.archiveEmptied(all, true);
        await new Promise((next) => setTimeout(next));
        await close();
        await done;
        expect(asked().at(-1)).toEqual(['Guji', 1.5, undefined]);
      });

      it('takes back all that went to the archive from one message at the end', async () => {
        toast.showUndoToast.and.resolveTo(true);
        const done = flow.archiveEmptied(bags, true);
        await new Promise((next) => setTimeout(next));
        await close();
        expect(toast.showUndoToast).not.toHaveBeenCalled();
        await close();
        await done;
        await new Promise((next) => setTimeout(next));

        expect(toast.showUndoToast).toHaveBeenCalledOnceWith(
          'EMPTY_BAG.ARCHIVED',
          { names: 'EMPTY_BAG.NAME and EMPTY_BAG.NAME' },
        );
        const [[archived]] = commands.undoArchive.calls.allArgs() as [
          { uuid: string; before: ArchivedValues }[],
        ][];
        expect(archived.map(({ uuid, before }) => [uuid, before])).toEqual([
          ['k', { rating: 0, note: '' }],
          ['g', { rating: 3, note: '' }],
        ]);
      });

      it('has a message for each in the list of the beans', async () => {
        const done = flow.archiveEmptied(bags);
        await new Promise((next) => setTimeout(next));
        await close();
        expect(toast.showUndoToast).toHaveBeenCalledOnceWith(
          'BEAN_ARCHIVED_UNDO',
          { name: 'Kiambu AA' },
        );
        await close();
        await done;
        expect(toast.showUndoToast).toHaveBeenCalledTimes(2);
      });
    });

    describe('and somebody keeps the bean or wipes the sheet away', () => {
      const closeWith = (given: Partial<ArchivedValues>) =>
        ask.and.callFake((_modal, _translate, _tablet, props) => {
          (props as BeanArchiveSheetProps).given?.(given);
          return Promise.resolve(undefined);
        });

      it('keeps the rating and the note that were given', async () => {
        closeWith({ rating: 4.5, note: 'Sweet' });
        await flow.archiveEmptied([{ bean, left: 4 }], true);
        expect(commands.saveEdit).toHaveBeenCalledOnceWith('k', {
          rating: 4.5,
          note: 'Sweet',
        });
        expect(commands.archive).not.toHaveBeenCalled();
      });

      it('stores nothing where nothing has changed', async () => {
        closeWith({ rating: 0 });
        await flow.archiveEmptied([{ bean, left: 4 }], true);
        expect(commands.saveEdit).not.toHaveBeenCalled();
      });

      it('stores nothing from the sheet of the list of the beans, which has "Cancel"', async () => {
        closeWith({ rating: 4.5 });
        await flow.archiveEmptied([{ bean, left: 4 }]);
        await flow.archive(bean);
        expect(commands.saveEdit).not.toHaveBeenCalled();
      });
    });
  });

  describe('for one of several bags of a coffee', () => {
    const year = new Date().getFullYear() - 1;
    const messages = () =>
      toast.showUndoToast.calls
        .allArgs()
        .map((args: unknown[]) => args.slice(0, 2));

    beforeEach(() => {
      groupOf.set('k', 'kiambu');
      TestBed.inject(TranslateService).setTranslation('en', {
        PREPARATION_LIST_DATE: 'D.M.',
        PREPARATION_LIST_DATE_YEAR: 'D.M.YYYY',
      });
      TestBed.inject(TranslateService).use('en');
    });

    it('names the bag by its roast date, as its name would sound like all', async () => {
      inStock.set('k', { finished: false, roastingDate: `${year}-12-08` });
      toast.showUndoToast.and.resolveTo(true);
      const undone = jasmine.createSpy('undone');

      await flow.archive(bean, {}, undone);
      await flow.unarchive(bean, undone);
      await new Promise((done) => setTimeout(done));

      const date = `8.12.${year}`;
      expect(messages()).toEqual([
        ['BEAN_PACK_ARCHIVED_UNDO', { date }],
        ['BEAN_PACK_UNARCHIVED_UNDO', { date }],
      ]);
      expect(undone).toHaveBeenCalledTimes(2);
    });

    it('says so without a roast date', async () => {
      await flow.archive(bean);
      await flow.unarchive(bean);

      expect(messages()).toEqual([
        ['BEAN_PACK_ARCHIVED_UNDATED', {}],
        ['BEAN_PACK_UNARCHIVED_UNDATED', {}],
      ]);
    });
  });
});
