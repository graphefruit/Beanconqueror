import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { IConnectedPreparationDevice } from '../../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UIToast } from '../../../../services/uiToast';
import { BaristamodeBrewStore } from '../../../../stores/baristamode/baristamode-brew.store';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { MemoryDatabase } from '../../../../test-utils/memory-database';
import { SHEET_DONE } from '../machine-sheet';
import { MachineStopSheetComponent } from '../machine-stop-sheet.component';
import { MachineStops } from '../machine-stops';
import { MachineWrites } from '../machine-writes';

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** The device as stored; `method` stores the one of the method it makes. */
let storedDevice: IConnectedPreparationDevice;

function method(customParams: Record<string, unknown>): IPreparation {
  const preparation = new Preparation();
  preparation.config.uuid = 'm1';
  preparation.connectedPreparationDevice.type =
    PreparationDeviceType.SANREMO_YOU;
  preparation.connectedPreparationDevice.url = 'http://10.0.0.2';
  preparation.connectedPreparationDevice.customParams = customParams;
  storedDevice = copy(preparation.connectedPreparationDevice);
  return copy<IPreparation>(preparation);
}

describe('MachineWrites and MachineStops', () => {
  let saveConnectedDevice: jasmine.Spy;
  let devicesStored: IConnectedPreparationDevice[];
  let showUndoToast: jasmine.Spy;
  let announceUndone: jasmine.Spy;
  let sheet: { data?: unknown; role?: string };
  let create: jasmine.Spy;
  let baristaShots: unknown[];

  beforeEach(() => {
    baristaShots = [];
    devicesStored = [];
    // Applies each change to the device as stored, as the store does.
    saveConnectedDevice = jasmine
      .createSpy('saveConnectedDevice')
      .and.callFake(
        (
          _uuid: string,
          change: (
            device: IConnectedPreparationDevice,
          ) => IConnectedPreparationDevice,
        ) => {
          storedDevice = copy(change(copy(storedDevice)));
          devicesStored.push(storedDevice);
          return Promise.resolve(true);
        },
      );
    showUndoToast = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    announceUndone = jasmine.createSpy('announceUndone');
    sheet = {};
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(sheet),
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: PreparationCommands, useValue: { saveConnectedDevice } },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        {
          provide: UIToast,
          useValue: {
            showUndoToast,
            showInfoToast: () => Promise.resolve(),
            announceUndone,
          },
        },
        { provide: ModalController, useValue: { create } },
        { provide: TabletLayoutService, useValue: { tablet: () => true } },
        {
          provide: BaristamodeBrewStore,
          useValue: { entries: () => baristaShots },
        },
      ],
    });
    TestBed.inject(TranslateService).use('de');
  });

  function stored(call = -1) {
    return devicesStored.at(call);
  }

  it('stores one setting and keeps the others', async () => {
    const writes = TestBed.inject(MachineWrites);

    await writes.param(method({ apiVersion: 'V2', a: 1 }), 'apiVersion', 'V1');

    expect(stored().customParams).toEqual({ apiVersion: 'V1', a: 1 });
  });

  it('applies each setting to the device as stored, so a setting stored meanwhile stays', async () => {
    const writes = TestBed.inject(MachineWrites);
    const shown = method({ apiVersion: 'V2' });

    await writes.param(shown, 'firmware', 'custom');
    await writes.param(shown, 'deckLight', 40);

    expect(stored().customParams).toEqual({
      apiVersion: 'V2',
      firmware: 'custom',
      deckLight: 40,
    });
  });

  it('takes back on Undo only what the reset changed', async () => {
    let undo!: (chosen: boolean) => void;
    showUndoToast.and.returnValue(
      new Promise<boolean>((resolve) => (undo = resolve)),
    );
    const preparation = method({ residualLagTimeP1: 0.7, stopAtWeightP1: 36 });
    const writes = TestBed.inject(MachineWrites);
    const [p1] = TestBed.inject(MachineStops).parts(preparation)[0].stops;

    const reset = writes.stop(
      preparation,
      p1.entry,
      { weight: 36, lag: 0.9 },
      { key: 'UNDO_KEY', params: {} },
    );
    await new Promise((resolve) => setTimeout(resolve));
    await writes.param(preparation, 'stopAtWeightP1', 38);
    undo(true);
    await reset;

    expect(stored().customParams).toEqual({
      residualLagTimeP1: 0.7,
      stopAtWeightP1: 38,
    });
  });

  it('stores a reset lag of a program and the value before on Undo', async () => {
    showUndoToast.and.resolveTo(true);
    spyOn(Date, 'now').and.returnValue(1_700_000_000_900);
    const preparation = method({ residualLagTimeP1: 0.7, stopAtWeightP1: 36 });
    const [p1] = TestBed.inject(MachineStops).parts(preparation)[0].stops;

    await TestBed.inject(MachineWrites).stop(
      preparation,
      p1.entry,
      { weight: 36, lag: 0.9 },
      { key: 'UNDO_KEY', params: { seconds: '0,90 s' } },
    );

    expect(stored(0).customParams.residualLagTimeP1).toBe(0.9);
    // From now on the card reads only the shots after this reset.
    expect(stored(0).customParams.residualLagTimeP1SetAt).toBe(1_700_000_000);
    expect(stored(1).customParams.residualLagTimeP1).toBe(0.7);
    expect(stored(1).customParams.residualLagTimeP1SetAt).toBeUndefined();
    expect(announceUndone).toHaveBeenCalled();
  });

  it('stores nothing and offers no Undo when nothing changed or was stored', async () => {
    const preparation = method({ stopAtWeightP1: 36 });
    const [p1] = TestBed.inject(MachineStops).parts(preparation)[0].stops;
    const writes = TestBed.inject(MachineWrites);
    const undo = { key: 'UNDO_KEY', params: {} };

    await writes.stop(preparation, p1.entry, { weight: 36, lag: 0.9 }, undo);
    expect(saveConnectedDevice).not.toHaveBeenCalled();

    saveConnectedDevice.and.resolveTo(false);
    await writes.stop(preparation, p1.entry, { weight: 38, lag: 0.9 }, undo);
    expect(showUndoToast).not.toHaveBeenCalled();
  });

  it('forgets a machine but keeps its lag, and brings it back on Undo', async () => {
    showUndoToast.and.resolveTo(true);
    const writes = TestBed.inject(MachineWrites);

    expect(
      await writes.disconnect(method({ residualLagTimeP1: 0.7 }), true, {
        key: 'FORGOTTEN',
        params: { name: 'Sanremo YOU' },
      }),
    ).toBeTrue();
    await new Promise((resolve) => setTimeout(resolve));

    expect(stored(0).type).toBe(PreparationDeviceType.NONE);
    expect(stored(0).url).toBe('');
    expect(stored(0).customParams.residualLagTimeP1).toBe(0.7);
    expect(stored(1).type).toBe(PreparationDeviceType.SANREMO_YOU);
    expect(stored(1).url).toBe('http://10.0.0.2');
  });

  it('disconnects and keeps the address', async () => {
    const writes = TestBed.inject(MachineWrites);

    await writes.disconnect(method({}), false, { key: 'X', params: {} });

    expect(stored().url).toBe('http://10.0.0.2');
    expect(stored().type).toBe(PreparationDeviceType.NONE);
  });

  it('opens a program in its sheet and stores what it answers', async () => {
    const stops = TestBed.inject(MachineStops);
    const preparation = method({ residualLagTime: 1.1 });
    const [barista, brew] = stops.parts(preparation);
    expect(barista.stops.length).toBe(4);
    expect(brew.stops.length).toBe(4);

    sheet = { data: { weight: 38, lag: 1.2 }, role: SHEET_DONE };
    await stops.open(preparation, brew.stops[1], 45);

    const options = create.calls.mostRecent().args[0];
    expect(options.component).toBe(MachineStopSheetComponent);
    expect(options.componentProps.volume).toBe(45);
    expect(options.componentProps.type).toBe(PreparationDeviceType.SANREMO_YOU);
    // A machine connected before starts like last time: the weight is only
    // what a new brew falls back to.
    expect(options.componentProps.startNote).toBe(
      'PREPARATION_MACHINE_STOP_START_NOTE',
    );
    // A dialog on a tablet: no breakpoints of a sheet.
    expect(options.breakpoints).toBeUndefined();
    expect(stored().customParams).toEqual({
      residualLagTime: 1.1,
      brewStopAtWeightP2: 38,
      brewResidualLagTimeP2: 1.2,
    });
    expect(showUndoToast).not.toHaveBeenCalled();

    // The barista mode has no start value.
    sheet = { role: 'cancel' };
    await stops.open(preparation, barista.stops[0], undefined);
    expect(create.calls.mostRecent().args[0].componentProps.startNote).toBe('');
    const fixed = method({ stopWeightStart: 'fixed' });
    await stops.open(fixed, stops.parts(fixed)[1].stops[0], undefined);
    expect(create.calls.mostRecent().args[0].componentProps.startNote).toBe('');

    const before = saveConnectedDevice.calls.count();
    await stops.open(preparation, brew.stops[1], undefined);
    expect(saveConnectedDevice.calls.count()).toBe(before);
  });

  it('asks what new brews start from and stores only a new answer', async () => {
    const stops = TestBed.inject(MachineStops);
    const preparation = method({ stopWeightStart: 'bean' });
    expect(stops.startKey(preparation)).toBe(
      'PREPARATION_MACHINE_STOP_START_BEAN',
    );

    sheet = { data: 'bean', role: 'choose' };
    await stops.chooseStart(preparation);
    expect(saveConnectedDevice).not.toHaveBeenCalled();

    sheet = { data: 'fixed', role: 'choose' };
    await stops.chooseStart(preparation);
    expect(stored().customParams.stopWeightStart).toBe('fixed');
    expect(
      create.calls
        .mostRecent()
        .args[0].componentProps.options.map(
          (option: { value: string }) => option.value,
        ),
    ).toEqual(['fixed', 'bean', 'last']);
  });

  it('says "on the same program" only of a machine with programs', async () => {
    const stops = TestBed.inject(MachineStops);
    const hints = (): string[] =>
      (
        create.calls.mostRecent().args[0].componentProps.options as {
          hint: string;
        }[]
      ).map((option) => option.hint);
    sheet = { role: 'cancel' };

    await stops.chooseStart(method({}));
    expect(hints()).toEqual([
      'PREPARATION_MACHINE_STOP_START_FIXED_HINT',
      'PREPARATION_MACHINE_STOP_START_BEAN_HINT',
      'PREPARATION_MACHINE_STOP_START_LAST_HINT',
    ]);

    const move2 = method({});
    move2.connectedPreparationDevice.type = PreparationDeviceType.MOVE2;
    await stops.chooseStart(move2);
    expect(hints()).toEqual([
      'PREPARATION_MACHINE_STOP_START_FIXED_HINT_SINGLE',
      'PREPARATION_MACHINE_STOP_START_BEAN_HINT_SINGLE',
      'PREPARATION_MACHINE_STOP_START_LAST_HINT_SINGLE',
    ]);
  });

  it('reads the programs of a Sanremo YOU from the shots of the barista mode the weight stopped', () => {
    // Only the barista mode stores a shot with its program and target weight.
    const shot = (at: number, weight: number, stopped: boolean) => ({
      config: { uuid: `s${at}`, unix_timestamp: at },
      method_of_preparation: 'm1',
      pressure_profile: 'P1',
      desired_beverage_quantity: 36,
      brew_beverage_quantity: weight,
      stopped_by_weight: stopped,
    });
    baristaShots = [
      ...[1, 2, 3, 4, 5].map((at) => shot(at, 36.2, true)),
      // Stopped by hand at 22 g: no shot of the lag.
      shot(6, 22, false),
    ];

    const shown = TestBed.inject(MachineStops).parts(method({}))[0].stops;

    expect(shown[0].entry.lag.misses).toEqual([0.2, 0.2, 0.2, 0.2, 0.2]);
    expect(shown[0].entry.lag.summary.state).toBe('settled');
    expect(shown[1].entry.lag.summary.state).toBe('learning');
  });
});

describe('MachineWrites on the stored methods', () => {
  let db: MemoryDatabase;

  beforeEach(async () => {
    db = new MemoryDatabase();
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        {
          provide: UIToast,
          useValue: {
            showUndoToast: () => Promise.resolve(false),
            announceUndone: () => undefined,
          },
        },
      ],
    });
    db.values.set('PREPARATION', [method({ apiVersion: 'V2' })]);
    await TestBed.inject(UIPreparationStorage).initializeStorage();
    TestBed.inject(PreparationStore);
    await Promise.resolve();
  });

  it('keeps both of two settings changed at once', async () => {
    const writes = TestBed.inject(MachineWrites);
    const shown = TestBed.inject(PreparationStore).entries()[0];

    expect(
      await Promise.all([
        writes.param(shown, 'firmware', 'custom'),
        writes.param(shown, 'deckLight', 40),
      ]),
    ).toEqual([true, true]);

    const [stored] = db.values.get('PREPARATION') as IPreparation[];
    expect(stored.connectedPreparationDevice.customParams).toEqual({
      apiVersion: 'V2',
      firmware: 'custom',
      deckLight: 40,
    });
  });
});
