import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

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
    'archive' | 'undoArchive' | 'unarchive' | 'finish',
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

  beforeEach(() => {
    commands = {
      archive: jasmine.createSpy('archive'),
      undoArchive: jasmine.createSpy('undoArchive'),
      unarchive: jasmine.createSpy('unarchive'),
      finish: jasmine.createSpy('finish'),
    };
    commands.archive.and.resolveTo(true);
    commands.undoArchive.and.resolveTo(true);
    commands.unarchive.and.resolveTo(true);
    commands.finish.and.resolveTo(true);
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
          useValue: {
            byUuid: () =>
              new Map([
                ['k', { finished: false }],
                ['old', { finished: true }],
              ]),
          },
        },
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
    expect(commands.undoArchive).toHaveBeenCalledOnceWith(
      'k',
      { rating: 0, note: '' },
      { rating: 4, note: 'Sweet' },
    );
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

      expect(await flow.archiveEmpty(bean, 4)).toBeTrue();

      expect(shown().left).toBe(4);
      expect(storage.set).toHaveBeenCalledOnceWith('ASKED_EMPTY_BEANS', {});
    });

    it('remembers a closed sheet and asks again only at another weight', async () => {
      ask.and.resolveTo(undefined);

      expect(await flow.archiveEmpty(bean, 4)).toBeFalse();
      expect(stored).toEqual({ k: 250 });
      expect(await flow.archiveEmpty(bean, 2)).toBeFalse();
      expect(ask).toHaveBeenCalledTimes(1);

      await flow.archiveEmpty({ ...bean, weight: 500 }, 3);
      expect(ask).toHaveBeenCalledTimes(2);
      expect(stored).toEqual({ k: 500 });
    });

    it('still asks when the list cannot be read, and keeps going when it cannot be stored', async () => {
      storage.get.and.rejectWith(new Error('locked'));
      storage.set.and.rejectWith(new Error('locked'));
      ask.and.resolveTo(undefined);

      expect(await flow.archiveEmpty(bean, 4)).toBeFalse();
      expect(ask).toHaveBeenCalledTimes(1);
    });
  });
});
