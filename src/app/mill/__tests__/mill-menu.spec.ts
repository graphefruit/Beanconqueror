import { Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { GrinderDevice } from '../../../classes/devices/grinderBluetoothDevice';
import { GrinderType } from '../../../classes/devices/types';
import { Mill } from '../../../classes/mill/mill';
import { SheetGroup } from '../../../components/ui/action-sheet/action-sheet.component';
import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { QuestionSheetComponent } from '../../../components/ui/question-sheet/question-sheet.component';
import { MILL_ACTION } from '../../../enums/mills/millActions';
import { IMill, IMillBurr } from '../../../interfaces/mill/iMill';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { DeviceState } from '../../../stores/devices/device-state';
import { MillActionRunner } from '../../../stores/mills/mill-action-runner';
import { MillStore } from '../../../stores/mills/mill.store';
import { MillMenu } from '../mill-menu';
import { MillMergeComponent } from '../mill-merge/mill-merge.component';

function burr(uuid: string, archived = false): IMillBurr {
  return {
    config: { uuid, unix_timestamp: 1 },
    name: uuid.toUpperCase(),
    archived,
  };
}

function mill(uuid: string, fields: Partial<IMill> = {}): DeepReadonly<IMill> {
  const entry = new Mill();
  entry.name = uuid;
  entry.config.uuid = uuid;
  return { ...(JSON.parse(JSON.stringify(entry)) as IMill), ...fields };
}

describe('MillMenu', () => {
  // "df64" has its base burrs, "ssp" taken over from the archived grinder
  // "ssp", and its own "mp".
  const DF64 = mill('df64', {
    burrs: [burr('df64'), burr('ssp'), burr('mp')],
  });
  const SSP = mill('ssp', { finished: true });
  const NICHE = mill('niche');
  const OLD = mill('old', { finished: true });
  const entries = signal<readonly DeepReadonly<IMill>[]>([]);
  const byMill = signal<ReadonlyMap<string, { brews: number }>>(new Map());
  let menu: MillMenu;
  let created: {
    component: unknown;
    componentProps: Record<string, unknown>;
  }[];
  let answers: { data?: unknown; role?: string }[];
  let runner: jasmine.SpyObj<MillActionRunner>;
  let ask: jasmine.Spy<typeof QuestionSheetComponent.ask>;
  let instant: jasmine.Spy;
  let toast: jasmine.SpyObj<UIToast>;
  /** The burrs of each brew of the grinder "df64". */
  let brewed: string[];

  beforeEach(() => {
    brewed = ['ssp', 'mp', 'mp'];
    entries.set([DF64, SSP, NICHE, OLD]);
    byMill.set(new Map());
    created = [];
    answers = [];
    runner = Object.assign(
      jasmine.createSpyObj<MillActionRunner>('MillActionRunner', [
        'split',
        'installBurr',
      ]),
      { hidden: signal<ReadonlySet<string>>(new Set()) },
    );
    runner.split.and.resolveTo(true);
    ask = spyOn(QuestionSheetComponent, 'ask').and.resolveTo('split');
    toast = jasmine.createSpyObj<UIToast>('UIToast', ['showInfoToast']);
    toast.showInfoToast.and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: MillStore, useValue: { entries } },
        { provide: MillActionRunner, useValue: runner },
        { provide: UIToast, useValue: toast },
        {
          provide: BrewUsageStore,
          useValue: {
            byMill,
            storedBrewsOf: () =>
              brewed.map((mill_burr, at) => ({
                config: { uuid: `b${at}` },
                mill: 'df64',
                mill_burr,
              })),
          },
        },
        { provide: UIBrewHelper, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: TabletLayoutService,
          useValue: { tablet: signal(false) },
        },
        {
          provide: ModalController,
          useValue: {
            create: (options: (typeof created)[number]) => {
              created.push(options);
              return Promise.resolve({
                present: () => Promise.resolve(),
                querySelector: () => null,
                onWillDismiss: () => Promise.resolve(answers.shift() ?? {}),
              });
            },
          },
        },
      ],
    });
    instant = spyOn(
      TestBed.inject(TranslateService),
      'instant',
    ).and.callThrough();
    menu = TestBed.inject(MillMenu);
  });

  /** The roles of the sheet "More actions" of `entry`, after Edit. */
  async function shown(
    entry: DeepReadonly<IMill>,
    inDetail = false,
  ): Promise<string[]> {
    await menu.pick(entry, inDetail);
    const groups = created.at(-1).componentProps.groups as Signal<
      readonly SheetGroup[]
    >;
    const roles = groups().flatMap((group) =>
      group.actions.map((entry) => entry.role),
    );
    return roles.slice(roles.indexOf(MILL_ACTION.EDIT) + 1);
  }

  it('shows the sheet under the name of the grinder, the details first', async () => {
    answers.push({ role: MILL_ACTION.DETAIL });

    expect(await menu.pick(NICHE)).toBe(MILL_ACTION.DETAIL);

    const options = created.at(-1) as unknown as {
      id: string;
      componentProps: { title: string; groups: Signal<SheetGroup[]> };
    };
    expect(options.id).toBe('mill-actions');
    expect(options.componentProps.title).toBe('niche');
    expect(
      options.componentProps.groups()[0].actions.map((entry) => entry.role),
    ).toEqual([MILL_ACTION.DETAIL, MILL_ACTION.EDIT]);
  });

  it('offers the Bluetooth grinder of a mill in the list and in the detail', async () => {
    const connectedMillDevice = {
      type: GrinderType.BOOKOO_MOTTO,
      bluetoothId: 'AA:BB',
      bluetoothName: 'BOOKOO MT80 1',
      label: '',
      stayConnected: true,
    };
    const ways = async (fields: Partial<IMill>, inDetail: boolean) => {
      const roles = await shown(mill('motto', fields), inDetail);
      return roles.filter((role) => role.includes('GRINDER'));
    };
    for (const inDetail of [false, true]) {
      expect(await ways({ model: 'bookoo-motto-80' }, inDetail)).toEqual([
        'CONNECT_GRINDER',
      ]);
      expect(await ways({ connectedMillDevice }, inDetail)).toEqual([
        'RECONNECT_GRINDER',
        'GRINDER_SETTINGS',
      ]);
      expect(
        await ways({ connectedMillDevice, finished: true }, inDetail),
      ).toEqual(['GRINDER_SETTINGS']);
      expect(await ways({ model: 'comandante-c40' }, inDetail)).toEqual([]);
    }
    TestBed.inject(DeviceState).setGrinder({
      device_id: 'aa:bb',
      device_name: '',
    } as GrinderDevice);
    expect(await ways({ connectedMillDevice }, true)).toEqual([
      'GRINDER_SETTINGS',
    ]);
  });

  it('leaves out the details in the detail', async () => {
    await menu.pick(NICHE, true);
    const groups = created.at(-1).componentProps.groups as Signal<
      readonly SheetGroup[]
    >;
    expect(groups()[0].actions.map((entry) => entry.role)).toEqual([
      MILL_ACTION.EDIT,
    ]);
  });

  it('writes out the number of brews in the language of the app', async () => {
    byMill.set(new Map([['niche', { brews: 1312 }]]));
    TestBed.inject(TranslateService).use('de');

    await menu.pick(NICHE);

    const groups = created.at(-1).componentProps.groups as Signal<
      readonly SheetGroup[]
    >;
    expect(groups()[1].actions[0]).toEqual(
      jasmine.objectContaining({
        role: MILL_ACTION.SHOW_BREWS,
        count: '1.312',
      }),
    );
  });

  it('offers splitting and merging for a current grinder with burrs', async () => {
    expect(await shown(DF64)).toEqual([
      MILL_ACTION.CHANGE_BURRS,
      MILL_ACTION.SPLIT,
      MILL_ACTION.MERGE,
      MILL_ACTION.CONNECT_GRINDER,
      MILL_ACTION.ARCHIVE,
      MILL_ACTION.DELETE,
    ]);
    expect(await shown(NICHE)).toEqual([
      MILL_ACTION.MERGE,
      MILL_ACTION.CONNECT_GRINDER,
      MILL_ACTION.ARCHIVE,
      MILL_ACTION.DELETE,
    ]);
  });

  it('brings a merged grinder back only by splitting', async () => {
    expect(await shown(SSP)).toEqual([MILL_ACTION.SPLIT, MILL_ACTION.DELETE]);
    expect(await shown(OLD)).toEqual([
      MILL_ACTION.UNARCHIVE,
      MILL_ACTION.DELETE,
    ]);
  });

  it('still splits off at an archived main grinder, as merged ones are hidden', async () => {
    const archived = { ...DF64, finished: true };
    entries.set([archived, SSP, NICHE]);

    expect(await shown(archived)).toEqual([
      MILL_ACTION.CHANGE_BURRS,
      MILL_ACTION.SPLIT,
      MILL_ACTION.UNARCHIVE,
      MILL_ACTION.DELETE,
    ]);
  });

  it('keeps the burrs of a merged grinder when the main grinder has no others in use', async () => {
    // Its base burrs are archived: splitting would leave it without burrs.
    entries.set([
      mill('df64', { burrs: [burr('df64', true), burr('ssp')] }),
      SSP,
      NICHE,
    ]);

    expect(await shown(SSP)).toEqual([MILL_ACTION.DELETE]);
    await menu.run(SSP, MILL_ACTION.SPLIT, () => undefined);
    expect(runner.split.calls.count()).toBe(0);
  });

  it('offers merging from two current grinders on', async () => {
    expect(await shown(DF64)).toContain(MILL_ACTION.MERGE);
    entries.set([DF64, SSP]);
    expect(await shown(DF64)).not.toContain(MILL_ACTION.MERGE);
  });

  it('opens the wizard at the grinder and names the main grinder after merging', async () => {
    const open = spyOn(MillMergeComponent, 'open').and.resolveTo('df64');
    const merged = jasmine.createSpy('merged');

    await menu.run(NICHE, MILL_ACTION.MERGE, () => undefined, merged);

    expect(open.calls.mostRecent().args.slice(1)).toEqual([false, 'niche']);
    expect(merged).toHaveBeenCalledOnceWith('df64');
    expect(toast.showInfoToast.calls.count()).toBe(1);
  });

  it('shows nothing when the wizard is closed', async () => {
    spyOn(MillMergeComponent, 'open').and.resolveTo(undefined);
    const merged = jasmine.createSpy('merged');

    await menu.run(NICHE, MILL_ACTION.MERGE, () => undefined, merged);

    expect(merged).not.toHaveBeenCalled();
    expect(toast.showInfoToast.calls.count()).toBe(0);
  });

  it('installs the burrs chosen, with the installed ones marked', async () => {
    answers.push({ data: 'ssp', role: CHOSEN_ROLE });

    await menu.run(DF64, MILL_ACTION.CHANGE_BURRS, () => undefined);

    expect(created.at(-1).componentProps).toEqual(
      jasmine.objectContaining({
        value: 'df64',
        options: [
          { value: 'df64', label: 'DF64' },
          { value: 'ssp', label: 'SSP' },
          { value: 'mp', label: 'MP' },
        ],
      }),
    );
    expect(runner.installBurr.calls.allArgs()).toEqual([
      ['df64', { uuid: 'ssp', name: 'SSP' }, 'df64'],
    ]);
  });

  it('installs nothing for the same burrs or none', async () => {
    answers.push({ data: 'df64', role: CHOSEN_ROLE }, {});

    await menu.changeBurrs(DF64);
    await menu.changeBurrs(DF64);

    expect(runner.installBurr.calls.count()).toBe(0);
  });

  it('splits a merged grinder off the grinder it went to, after asking', async () => {
    const gone = jasmine.createSpy('gone');

    await menu.run(SSP, MILL_ACTION.SPLIT, gone);

    const [, question] = ask.calls.mostRecent().args;
    expect(question.text).toBe('MILL_SPLIT_TEXT_BACK_ONE');
    expect(instant).toHaveBeenCalledWith('MILL_SPLIT_TEXT_BACK_ONE', {
      count: 1,
      burr: 'SSP',
      name: 'ssp',
      target: 'df64',
    });
    // The first answer has the focus, so it is the one that changes nothing.
    expect(question.answers.map(({ answer }) => answer)).toEqual([
      'cancel',
      'split',
    ]);
    expect(runner.split.calls.allArgs()).toEqual([['df64', 'ssp']]);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('lets the user choose which burrs to split off, and stops on Cancel', async () => {
    answers.push({ data: 'mp', role: CHOSEN_ROLE });
    ask.and.resolveTo('cancel');

    await menu.run(DF64, MILL_ACTION.SPLIT, () => undefined);

    const options = created.at(-1).componentProps.options as {
      value: string;
    }[];
    expect(options.map((option) => option.value)).toEqual(['ssp', 'mp']);
    expect(ask.calls.mostRecent().args[1].text).toBe(
      'MILL_SPLIT_TEXT_NEW_OTHER',
    );
    expect(runner.split.calls.count()).toBe(0);

    // Closed without an answer.
    answers.push({ data: 'mp', role: CHOSEN_ROLE });
    ask.and.resolveTo(undefined);
    await menu.run(DF64, MILL_ACTION.SPLIT, () => undefined);
    expect(ask.calls.count()).toBe(2);
    expect(runner.split.calls.count()).toBe(0);
  });

  it('asks with a sentence of its own for burrs without brews', async () => {
    brewed = [];

    await menu.run(SSP, MILL_ACTION.SPLIT, () => undefined);
    expect(ask.calls.mostRecent().args[1].text).toBe(
      'MILL_SPLIT_TEXT_BACK_NO_BREWS',
    );

    answers.push({ data: 'mp', role: CHOSEN_ROLE });
    await menu.run(DF64, MILL_ACTION.SPLIT, () => undefined);
    expect(ask.calls.mostRecent().args[1].text).toBe(
      'MILL_SPLIT_TEXT_NEW_NO_BREWS',
    );
    expect(instant).toHaveBeenCalledWith('MILL_SPLIT_TEXT_NEW_NO_BREWS', {
      count: 0,
      burr: 'MP',
      name: 'MP',
      target: 'df64',
    });
  });

  it('splits nothing when no burrs are chosen', async () => {
    await menu.run(DF64, MILL_ACTION.SPLIT, () => undefined);

    expect(ask.calls.count()).toBe(0);
    expect(runner.split.calls.count()).toBe(0);
  });
});
