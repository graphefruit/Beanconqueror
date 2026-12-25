import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TestBed } from '@angular/core/testing';

import { BARISTA_SERIES } from '../../../brew-session/brew-modes';
import { Shot } from '../../../brew-session/brew-session';
import { BrewSessions } from '../../../brew-session/brew-sessions.service';
import BaristamodeBrew from '../../../classes/brew/baristamodeBrew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { Settings } from '../../../classes/settings/settings';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { IBaristamodeBrew } from '../../../interfaces/brew/iBaristamodeBrew';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIAlert } from '../../../services/uiAlert';
import { UIBaristamodeBrewStorage } from '../../../services/uiBaristamodeBrewStorage';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UILog } from '../../../services/uiLog';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import { drainMicrotasks } from '../../../test-utils/fake-clock';
import { FakeDisk } from '../../../test-utils/fake-disk';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { provideStandIn } from '../../../test-utils/provide-stand-in';
import { shotOf, StandInSession } from '../../../test-utils/stand-in-session';
import { storedPreparation } from '../../preparations/__tests__/preparation-fixtures';
import { PreparationCommands } from '../../preparations/preparation-commands';
import { SettingsStore } from '../../settings/settings.store';
import { BaristaShotRecorder } from '../barista-shot-recorder.service';
import { ShotAtItsEnd } from '../barista-shot-rules';
import { BaristamodeBrewCommands } from '../baristamode-brew-commands';

const SHOTS = 'BARISTAMODE_BREWS';
const METHODS = 'PREPARATION';
const END: ShotAtItsEnd = { preparation: 'machine', water: 41, away: [] };

/** A message that nobody has closed yet. */
const OPEN = new Promise<void>(() => undefined);

function curve(): BrewFlow {
  const flow = new BrewFlow();
  flow.pressureFlow.push({
    timestamp: '08:12:01.100',
    brew_time: '1.1',
    actual_pressure: 9,
    old_pressure: 8.9,
  });
  return flow;
}

/** A shot of the first program that its weight has stopped, which teaches the lag. */
const aShot = (different: Partial<Shot> = {}): Shot =>
  shotOf({
    measured: { time: { seconds: 27, milliseconds: 0 }, beverage: 36.2 },
    flow: curve(),
    stoppedBy: 'flowEnded',
    program: 'P1',
    target: { grams: 36, by: 'machine' },
    lesson: { of: 'machine', used: 0.9, lag: 0.85 },
    ...different,
  });

/** The page of the barista mode, as far as it has a part in keeping a shot. */
@Component({ selector: 'app-any-page', template: '' })
class AnyPageComponent {
  constructor() {
    const recorder = inject(BaristaShotRecorder);
    inject(BrewSessions)
      .open({
        mode: BARISTA_SERIES,
        plan: () => ({
          style: PREPARATION_STYLE_TYPE.ESPRESSO,
          dose: 0,
          beverage: 0,
          wants: { bloom: false, firstDrip: false },
          oneOfTwoCups: false,
        }),
      })
      .events$.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event.kind === 'stopped') {
          void recorder.record(event.shot, END);
        }
      });
  }
}

describe('BaristaShotRecorder', () => {
  let db: MemoryDatabase;
  let disk: FakeDisk;
  let session: StandInSession;
  let settings: Settings;
  let showMessage: jasmine.Spy;
  let upload: jasmine.Spy;

  beforeEach(() => {
    db = new MemoryDatabase();
    disk = new FakeDisk();
    session = new StandInSession();
    settings = new Settings();
    settings.visualizer_active = true;
    settings.visualizer_upload_automatic = true;
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    upload = jasmine.createSpy('upload').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIFileHelper, useValue: disk },
        { provide: SettingsStore, useValue: { settings: signal(settings) } },
        {
          provide: VisualizerService,
          useValue: { uploadBaristamodeBrewToVisualizer: upload },
        },
        provideStandIn(session),
      ],
    });
  });

  afterEach(() => session.dispose());

  /** The app has read its data; `params` is what it keeps of the machine. */
  async function start(
    params: Record<string, unknown> = {},
  ): Promise<BaristaShotRecorder> {
    const method = storedPreparation('machine');
    Object.assign(method.connectedPreparationDevice, {
      type: PreparationDeviceType.SANREMO_YOU,
      customParams: params,
    });
    db.values.set(METHODS, [method]);
    await TestBed.inject(UIPreparationStorage).initializeStorage();
    await TestBed.inject(UIBaristamodeBrewStorage).initializeStorage();
    const recorder = TestBed.inject(BaristaShotRecorder);
    await drainMicrotasks();
    return recorder;
  }

  const entries = () => db.entries<IBaristamodeBrew>(SHOTS);
  const machineParams = () =>
    db.entry<IPreparation>(METHODS).connectedPreparationDevice
      .customParams as Record<string, unknown>;

  it('keeps a shot with its graph, and its program learns the lag from it', async () => {
    const recorder = await start({ stopAtWeightP1: 36 });
    const shot = aShot();

    const recorded = await recorder.record(shot, END);
    await drainMicrotasks();

    const [entry, ...others] = entries();
    expect(others).toEqual([]);
    expect(entry).toEqual(
      jasmine.objectContaining({
        pressure_profile: 'P1',
        brew_time: 27,
        brew_beverage_quantity: 36.2,
        brew_beverage_quantity_type: 'GR' as BREW_QUANTITY_TYPES_ENUM,
        desired_beverage_quantity: 36,
        water_volume_intake: 41,
        method_of_preparation: 'machine',
        customInformation: { visualizer_id: '' },
      }),
    );
    expect(entry.flow_profile).toBe(
      `baristamode/${entry.config.uuid}_flow_profile.json`,
    );
    expect(JSON.parse(disk.files.get(entry.flow_profile))).toEqual(
      JSON.parse(JSON.stringify(shot.flow)),
    );
    expect(machineParams()).toEqual({
      stopAtWeightP1: 36,
      residualLagTimeP1: 0.85,
    });
    expect(recorded.shot).toEqual(entry);
    expect(recorded.flowProfileLost).toBeFalse();
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('keeps it whole when its page is left in the turn in which it stops', async () => {
    await start();
    const page = TestBed.createComponent(AnyPageComponent);
    session.start('machine', 'P1');
    session.stop(aShot());
    page.destroy();
    await drainMicrotasks();

    expect(entries().map((shot) => shot.brew_beverage_quantity)).toEqual([
      36.2,
    ]);
    expect(disk.files.has(entries()[0].flow_profile)).toBeTrue();
    expect(machineParams()).toEqual({ residualLagTimeP1: 0.85 });
    expect(upload).toHaveBeenCalledTimes(1);
  });

  describe('changes nothing at the machine for a shot', () => {
    for (const { name, different } of [
      { name: 'that teaches nothing', different: { lesson: undefined } },
      {
        name: 'that confirms the lag it ran with',
        different: { lesson: { of: 'machine', used: 0.9, lag: 0.9 } },
      },
      {
        name: 'that the webhook learns from',
        different: { lesson: { of: 'webhook', used: 0.9, lag: 0.85 } },
      },
      {
        name: 'whose program the machine has not named',
        different: { program: undefined },
      },
    ] satisfies { name: string; different: Partial<Shot> }[]) {
      it(name, async () => {
        const recorder = await start();
        await recorder.record(aShot(different), END);
        await drainMicrotasks();
        expect(db.writes(METHODS)).toBe(0);
        expect(entries().length).toBe(1);
      });
    }

    it('that ran with another lag than the one set since', async () => {
      const recorder = await start({ residualLagTimeP1: 1.2 });
      await recorder.record(aShot(), END);
      await drainMicrotasks();
      expect(machineParams()).toEqual({ residualLagTimeP1: 1.2 });
    });
  });

  it('keeps a shot whose lag cannot be stored, before the user has closed the message about that', async () => {
    const recorder = await start();
    spyOn(
      TestBed.inject(PreparationCommands),
      'saveConnectedDevice',
    ).and.resolveTo(false);
    showMessage.and.returnValue(OPEN);

    expect(await recorder.record(aShot(), END)).toBeDefined();
    expect(entries().length).toBe(1);
    expect(showMessage.calls.allArgs()).toEqual([
      ['STORAGE_SAVE_FAILED', undefined, undefined, true],
    ]);
  });

  it('keeps a shot whose lag fails to be stored, and logs why', async () => {
    const recorder = await start();
    const failure = new Error('no such device');
    spyOn(
      TestBed.inject(PreparationCommands),
      'saveConnectedDevice',
    ).and.rejectWith(failure);

    await recorder.record(aShot(), END);
    await drainMicrotasks();

    expect(entries().length).toBe(1);
    const { error } = TestBed.inject(UILog) as unknown as {
      error: jasmine.Spy;
    };
    expect(error).toHaveBeenCalledOnceWith(
      'Sanremo lag time could not be learned',
      failure,
    );
  });

  it('gives no shot when it finds no room, writes no graph and sends nothing', async () => {
    const recorder = await start();
    db.failingWrites.add(SHOTS);

    expect(await recorder.record(aShot(), END)).toBeUndefined();
    expect([entries(), [...disk.files], upload.calls.count()]).toEqual([
      [],
      [],
      0,
    ]);
    // The collection has told the user; a second message would say the same.
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('says that a shot was not stored where its collection has not', async () => {
    const recorder = await start();
    spyOn(TestBed.inject(BaristamodeBrewCommands), 'recordShot').and.resolveTo(
      undefined,
    );

    expect(await recorder.record(aShot(), END)).toBeUndefined();
    expect(showMessage.calls.allArgs()).toEqual([
      ['STORAGE_SAVE_FAILED', undefined, undefined, true],
    ]);
  });

  it('gives a shot whose graph finds no room, says so without waiting for an answer, and sends nothing', async () => {
    const recorder = await start();
    disk.refuses = () => true;
    showMessage.and.returnValue(OPEN);

    const { flowProfileLost, shot } = await recorder.record(aShot(), END);

    expect([flowProfileLost, shot.flow_profile]).toEqual([true, '']);
    expect(entries().map(({ config }) => config.uuid)).toEqual([
      shot.config.uuid,
    ]);
    expect(showMessage.calls.allArgs()).toEqual([
      ['BARISTAMODE_SHOT_GRAPH_NOT_SAVED', 'CARE', undefined, true],
    ]);
    expect(upload).not.toHaveBeenCalled();
  });

  describe('sends to Visualizer', () => {
    it('a shot that is stored, once it has its graph', async () => {
      const recorder = await start();
      await recorder.record(aShot(), END);

      const [[sent]] = upload.calls.allArgs() as [BaristamodeBrew][];
      expect(sent).toBeInstanceOf(BaristamodeBrew);
      expect([sent.config.uuid, sent.flow_profile]).toEqual([
        entries()[0].config.uuid,
        entries()[0].flow_profile,
      ]);
    });

    it('without holding up what comes after the shot, also when it does not take it', async () => {
      const recorder = await start();
      let refuse: (reason: Error) => void;
      upload.and.returnValue(
        new Promise((_, reject) => {
          refuse = reject;
        }),
      );

      expect(await recorder.record(aShot(), END)).toBeDefined();
      refuse(new Error('offline'));
      await drainMicrotasks();
      expect(showMessage).not.toHaveBeenCalled();
    });

    it('and says in the log whether it does, and if not, why', async () => {
      const recorder = await start();
      const uiLog = TestBed.inject(UILog) as jasmine.SpyObj<UILog>;
      const said = async (flow = curve()) => {
        await recorder.record(aShot({ flow, lesson: undefined }), END);
        // The last line, as the storage logs the shot itself before.
        return uiLog.log.calls.mostRecent().args;
      };

      expect(await said()).toEqual(['Upload shot to visualizer']);
      expect(await said(new BrewFlow())).toEqual([
        'No flow profile given, dont upload',
      ]);
      settings.visualizer_active = false;
      expect(await said()).toEqual([
        'Visualizer not active or upload automatic not activated',
      ]);
    });

    it('no shot without a graph', async () => {
      const recorder = await start();
      await recorder.record(aShot({ flow: new BrewFlow() }), END);
      expect(entries().map(({ flow_profile }) => flow_profile)).toEqual(['']);
      expect(upload).not.toHaveBeenCalled();
    });

    for (const setting of [
      'visualizer_active',
      'visualizer_upload_automatic',
    ] as const) {
      it(`nothing with "${setting}" off`, async () => {
        settings[setting] = false;
        const recorder = await start();
        await recorder.record(aShot(), END);
        expect(entries().length).toBe(1);
        expect(upload).not.toHaveBeenCalled();
      });
    }
  });
});
