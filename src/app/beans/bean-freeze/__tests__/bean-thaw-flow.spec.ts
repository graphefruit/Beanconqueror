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
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UILog } from '../../../../services/uiLog';
import { ToastAction, UIToast } from '../../../../services/uiToast';
import {
  BeanFreezeCommands,
  Thawed,
} from '../../../../stores/beans/bean-freeze-commands';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore, ingestBean } from '../../../../stores/beans/bean.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { BeanPhotoCopies } from '../bean-photo-copies';
import { BeanThawFlow } from '../bean-thaw-flow';
import { ThawAnswer } from '../bean-thaw-sheet.component';

const NOW = Date.parse('2026-12-21T09:00:00.000Z');

function stored(fields: Partial<IBean> = {}): DeepReadonly<IBean> {
  const bean = new Bean();
  Object.assign(
    bean,
    { name: 'Gesha', weight: 60, frozenDate: '2026-08-20T09:00:00.000Z' },
    fields,
  );
  bean.config.uuid = 'gesha';
  return ingestBean(JSON.stringify(bean));
}

function thawed(mode: Thawed['mode'], grams = 0): Thawed {
  return {
    done: { before: stored(), after: stored(), portions: [] },
    mode,
    uuid: mode === 'part' ? 'part' : 'gesha',
    grams,
  };
}

describe('BeanThawFlow', () => {
  let flow: BeanThawFlow;
  let sheet: { data?: ThawAnswer; role?: string };
  let toast: Record<string, jasmine.Spy>;
  let helper: Record<string, jasmine.Spy>;
  let commands: Record<string, jasmine.Spy>;
  let photos: Record<string, jasmine.Spy>;
  let alert: Record<string, jasmine.Spy>;
  let track: jasmine.Spy;
  let usage: ReturnType<typeof signal<Map<string, BeanUsage>>>;
  let byUuid: ReturnType<typeof signal<Map<string, DeepReadonly<IBean>>>>;

  beforeEach(() => {
    sheet = {};
    toast = jasmine.createSpyObj('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.resolveTo(false);
    helper = jasmine.createSpyObj('UIBeanHelper', [
      'archiveBeanWithRatingQuestion',
    ]);
    helper.archiveBeanWithRatingQuestion.and.resolveTo();
    commands = jasmine.createSpyObj('BeanFreezeCommands', ['thaw', 'undo']);
    commands.thaw.and.resolveTo(thawed('whole'));
    commands.undo.and.resolveTo(true);
    photos = jasmine.createSpyObj('BeanPhotoCopies', ['remove']);
    photos.remove.and.resolveTo();
    alert = jasmine.createSpyObj('UIAlert', ['showMessage']);
    alert.showMessage.and.resolveTo();
    track = jasmine.createSpy('trackEvent');
    usage = signal(new Map());
    byUuid = signal(new Map([['gesha', stored()]]));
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
        { provide: BeanUsageStore, useValue: { usage } },
        { provide: BeanFreezeCommands, useValue: commands },
        { provide: BeanPhotoCopies, useValue: photos },
        { provide: AppClock, useValue: { now: signal(NOW) } },
        { provide: UIBeanHelper, useValue: helper },
        { provide: UIToast, useValue: toast },
        { provide: UIAlert, useValue: alert },
        { provide: UIAnalytics, useValue: { trackEvent: track } },
        { provide: UILog, useValue: { error: jasmine.createSpy('error') } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    flow = TestBed.inject(BeanThawFlow);
  });

  async function message(): Promise<{
    key: string;
    params: Record<string, string>;
    also?: ToastAction;
  }> {
    await new Promise((resolve) => setTimeout(resolve));
    const [key, params, options] = toast.showUndoToast.calls.mostRecent()
      .args as [
      string,
      Record<string, string>,
      { also?: readonly ToastAction[] },
    ];
    return { key, params, also: options.also?.[0] };
  }

  it('thaws nothing when the sheet is closed', async () => {
    expect(await flow.thaw(stored())).toBeUndefined();

    expect(toast.showUndoToast).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  it('shows the part thawed, with its grams in the message', async () => {
    sheet = {
      role: 'thawed',
      data: { thawed: thawed('part', 20), photos: ['c1.jpg'] },
    };

    expect(await flow.thaw(stored())).toBe('part');

    const shown = await message();
    expect(shown.key).toBe('BEAN_THAW_DONE_PART');
    expect(shown.params).toEqual({ name: 'Gesha', grams: '20\u00a0g' });
    expect(shown.also).toBeUndefined();
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('takes the thawing back with "Undo", the copied photos too', async () => {
    toast.showUndoToast.and.resolveTo(true);
    const answer = { thawed: thawed('part', 20), photos: ['c1.jpg'] };
    sheet = { role: 'thawed', data: answer };

    await flow.thaw(stored());
    await message();

    expect(commands.undo).toHaveBeenCalledOnceWith(answer.thawed.done);
    expect(photos.remove).toHaveBeenCalledOnceWith(['c1.jpg']);
    expect(toast.announceUndone).toHaveBeenCalled();
  });

  it('tells when "Undo" fails, changing nothing', async () => {
    toast.showUndoToast.and.resolveTo(true);
    commands.undo.and.resolveTo(false);
    sheet = { role: 'thawed', data: { thawed: thawed('whole'), photos: [] } };

    await flow.thaw(stored());
    await message();

    expect(photos.remove).not.toHaveBeenCalled();
    expect(alert.showMessage).toHaveBeenCalledWith(
      'BEAN_THAW_UNDO_FAILED',
      'CARE',
      undefined,
      true,
    );
  });

  it('thaws an old bean without a weight at once, with "Undo"', async () => {
    const old = stored({ weight: '' as unknown as number });

    expect(await flow.thaw(old)).toBe('gesha');

    expect(commands.thaw).toHaveBeenCalledOnceWith('gesha', {
      mode: 'whole',
      grams: 0,
      date: new Date(NOW).toISOString(),
    });
    expect((await message()).key).toBe('BEAN_THAW_DONE');
  });

  it('tells when an old bean could not be thawed', async () => {
    commands.thaw.and.rejectWith(new Error('broken'));

    expect(await flow.thaw(stored({ weight: 0 }))).toBeUndefined();

    expect(alert.showMessage).toHaveBeenCalledWith(
      'BEAN_THAW_NOTHING_THAWED',
      'CARE',
      undefined,
      true,
    );
    expect(toast.showUndoToast).not.toHaveBeenCalled();
  });

  it('thaws a bag brewed empty at once and offers the archive', async () => {
    usage.set(new Map([['gesha', { brews: 3, grams: 60, lastBrewAt: 1 }]]));

    await flow.thaw(stored());

    // Nothing left to share: no sheet, thawed whole.
    expect(commands.thaw).toHaveBeenCalledOnceWith('gesha', {
      mode: 'whole',
      grams: 0,
      date: new Date(NOW).toISOString(),
    });

    const shown = await message();
    expect(shown.key).toBe('BEAN_THAW_DONE_EMPTY');
    expect(shown.also?.text).toBe('Archivieren');
    expect(shown.also?.closes).toBeTrue();
    expect(await shown.also?.run()).toBeTrue();
    expect(helper.archiveBeanWithRatingQuestion).toHaveBeenCalledTimes(1);

    helper.archiveBeanWithRatingQuestion.and.rejectWith(new Error('gone'));
    expect(await shown.also?.run()).toBeFalse();
    byUuid.set(new Map());
    expect(await shown.also?.run()).toBeFalse();
  });
});
