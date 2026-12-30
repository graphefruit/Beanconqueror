import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Bean } from '../../../../classes/bean/bean';
import { IBean } from '../../../../interfaces/bean/iBean';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UILog } from '../../../../services/uiLog';
import { ToastAction, UIToast } from '../../../../services/uiToast';
import { BeanFreezeCommands } from '../../../../stores/beans/bean-freeze-commands';
import { BeanStore, ingestBean } from '../../../../stores/beans/bean.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { BeanArchiveFlow } from '../../bean-archive/bean-archive-flow';
import { BeanFreezeFlow, FREEZE_CLIPBOARD } from '../bean-freeze-flow';
import { FreezeAnswer } from '../bean-freeze-sheet.component';
import { BeanPhotoCopies } from '../bean-photo-copies';

function stored(fields: Partial<IBean> = {}): DeepReadonly<IBean> {
  const bean = new Bean();
  Object.assign(bean, { name: 'Kiambu AA', weight: 250 }, fields);
  bean.config.uuid = 'kiambu';
  return ingestBean(JSON.stringify(bean));
}

describe('BeanFreezeFlow', () => {
  let flow: BeanFreezeFlow;
  let sheet: { data?: FreezeAnswer; role?: string };
  let toast: Record<string, jasmine.Spy>;
  let archiveFlow: Record<string, jasmine.Spy>;
  let commands: Record<string, jasmine.Spy>;
  let photos: Record<string, jasmine.Spy>;
  let alert: Record<string, jasmine.Spy>;
  let track: jasmine.Spy;
  let write: jasmine.Spy;
  let byUuid: ReturnType<typeof signal<Map<string, DeepReadonly<IBean>>>>;

  const answer = (
    end: FreezeAnswer['frozen']['end'],
    ids: string[],
    portions = ids.map((_, i) => `p${i + 1}`),
  ): FreezeAnswer => ({
    frozen: {
      done: { before: stored(), after: stored({ weight: 150 }), portions },
      end,
      ids,
    },
    photos: ['c1.jpg'],
  });

  beforeEach(() => {
    sheet = {};
    toast = jasmine.createSpyObj('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.resolveTo(false);
    archiveFlow = jasmine.createSpyObj('BeanArchiveFlow', ['archive']);
    archiveFlow.archive.and.resolveTo(true);
    commands = jasmine.createSpyObj('BeanFreezeCommands', ['undo']);
    commands.undo.and.resolveTo(true);
    photos = jasmine.createSpyObj('BeanPhotoCopies', ['remove']);
    photos.remove.and.resolveTo();
    alert = jasmine.createSpyObj('UIAlert', ['showMessage']);
    alert.showMessage.and.resolveTo();
    track = jasmine.createSpy('trackEvent');
    byUuid = signal(new Map());
    write = jasmine.createSpy('write').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        {
          provide: ModalController,
          useValue: {
            create: () =>
              Promise.resolve({
                present: () => Promise.resolve(),
                onWillDismiss: () => Promise.resolve(sheet),
              }),
          },
        },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: BeanStore, useValue: { byUuid } },
        { provide: BeanFreezeCommands, useValue: commands },
        { provide: BeanPhotoCopies, useValue: photos },
        { provide: BeanArchiveFlow, useValue: archiveFlow },
        { provide: UIToast, useValue: toast },
        { provide: UIAlert, useValue: alert },
        { provide: UIAnalytics, useValue: { trackEvent: track } },
        { provide: UILog, useValue: { error: jasmine.createSpy('error') } },
        { provide: FREEZE_CLIPBOARD, useValue: { write } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    flow = TestBed.inject(BeanFreezeFlow);
  });

  /** The options of the message, once it has been shown. */
  async function message(): Promise<{
    key: string;
    params: Record<string, string>;
    said: string;
    also: readonly ToastAction[];
  }> {
    await new Promise((resolve) => setTimeout(resolve));
    const [key, params, options] = toast.showUndoToast.calls.mostRecent().args;
    return {
      key,
      params: params,
      said: options.said,
      also: options.also,
    };
  }

  it('does nothing when the sheet is closed', async () => {
    expect(await flow.freeze(stored())).toBeUndefined();

    expect(toast.showUndoToast).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  it('opens the archive sheet for a bag brewed empty', async () => {
    sheet = { role: 'archive' };

    expect(await flow.freeze(stored())).toBeUndefined();

    expect(archiveFlow.archive).toHaveBeenCalledTimes(1);
  });

  it('names the frozen ids, spelled for a screen reader, and shows the first portion', async () => {
    sheet = { role: 'frozen', data: answer('rest', ['b8i2d4', 'c1e7g3']) };

    expect(await flow.freeze(stored())).toBe('p1');

    const shown = await message();
    expect(shown.key).toBe('BEAN_FREEZE_DONE_OTHER');
    expect(shown.params.ids).toBe('b8i2d4, c1e7g3');
    expect(shown.said).toBe(
      '2 Portionen eingefroren: b 8 i 2 d 4, c 1 e 7 g 3',
    );
    expect(shown.also[0].text).toBe('IDs kopieren');
    expect(shown.also[0].done).toBe('✓ Kopiert');
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('shows the card first and offers to show it where the list hides it', async () => {
    sheet = { role: 'frozen', data: answer('rest', ['b8i2d4', 'c1e7g3']) };
    const shown = jasmine.createSpy('shown');
    const show = jasmine
      .createSpy('show')
      .and.callFake(() =>
        toast.showUndoToast.calls.count() === 0 ? shown : undefined,
      );

    await flow.freeze(stored(), show);
    const offered = await message();

    expect(show).toHaveBeenCalledOnceWith('p1');
    expect(offered.also.map((action) => action.text)).toEqual([
      'IDs kopieren',
      'Zeigen',
    ]);
    expect(await offered.also[1].run()).toBeTrue();
    expect(shown).toHaveBeenCalledTimes(1);
    expect(offered.also[1].done).toBe('✓ Gezeigt');
  });

  it('offers no Show where the list shows the card', async () => {
    sheet = { role: 'frozen', data: answer('rest', ['b8i2d4']) };

    await flow.freeze(stored(), () => undefined);

    expect((await message()).also.length).toBe(1);
  });

  it('names at most eight ids and copies all of them', async () => {
    const ids = Array.from({ length: 10 }, (_, i) => `id${i}`);
    sheet = { role: 'frozen', data: answer('rest', ids) };

    await flow.freeze(stored());
    const shown = await message();

    expect(shown.params.ids).toBe(`${ids.slice(0, 8).join(', ')}, …`);
    expect(await shown.also[0].run()).toBeTrue();
    expect(write).toHaveBeenCalledOnceWith({ string: ids.join(', ') });
  });

  it('tells when the ids could not be copied', async () => {
    sheet = { role: 'frozen', data: answer('whole', ['b8i2d4'], []) };
    write.and.rejectWith(new Error('denied'));

    expect(await flow.freeze(stored())).toBe('kiambu');
    const shown = await message();

    expect(shown.key).toBe('BEAN_FREEZE_DONE_WHOLE');
    expect(shown.also[0].text).toBe('ID kopieren');
    expect(await shown.also[0].run()).toBeFalse();
  });

  it('takes the freezing back and deletes the copied photos', async () => {
    toast.showUndoToast.and.resolveTo(true);
    const data = answer('rest', ['b8i2d4']);
    sheet = { role: 'frozen', data };

    await flow.freeze(stored());
    await new Promise((resolve) => setTimeout(resolve));

    expect(commands.undo).toHaveBeenCalledOnceWith(data.frozen.done);
    expect(photos.remove).toHaveBeenCalledOnceWith(['c1.jpg']);
    expect(toast.announceUndone).toHaveBeenCalled();
  });

  it('keeps the photos and tells when it cannot be taken back', async () => {
    toast.showUndoToast.and.resolveTo(true);
    commands.undo.and.resolveTo(false);
    sheet = { role: 'frozen', data: answer('rest', ['b8i2d4']) };

    await flow.freeze(stored());
    await new Promise((resolve) => setTimeout(resolve));

    expect(photos.remove).not.toHaveBeenCalled();
    expect(alert.showMessage).toHaveBeenCalledWith(
      'BEAN_FREEZE_UNDO_FAILED',
      'CARE',
      undefined,
      true,
    );
  });

  it('archives a used up bag with brews, and Undo takes the archiving back too', async () => {
    toast.showUndoToast.and.resolveTo(true);
    byUuid.set(new Map([['kiambu', stored({ weight: 50 })]]));
    archiveFlow.archive.and.callFake(() => {
      byUuid.set(new Map([['kiambu', stored({ weight: 50, finished: true })]]));
      return Promise.resolve(true);
    });
    sheet = { role: 'frozen', data: answer('archive', ['a1', 'a2']) };

    await flow.freeze(stored());
    const shown = await message();

    // The sheet says all of the bag went into the portions.
    expect(archiveFlow.archive).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ weight: 50 }),
      { frozen: true },
    );
    expect(shown.key).toBe('BEAN_FREEZE_DONE_ARCHIVED_OTHER');
    expect(commands.undo.calls.mostRecent().args[0].after?.finished).toBeTrue();
  });
});
