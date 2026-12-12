import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIToast } from '../../../../services/uiToast';
import { BaristamodeBrewStore } from '../../../../stores/baristamode/baristamode-brew.store';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { MachineLagSheetComponent } from '../machine-lag-sheet.component';
import { MachineLags } from '../machine-lags';
import { SHEET_DONE } from '../machine-sheet';
import { MachineWrites } from '../machine-writes';

function method(customParams: Record<string, unknown>): IPreparation {
  const preparation = new Preparation();
  preparation.config.uuid = 'm1';
  preparation.connectedPreparationDevice.type =
    PreparationDeviceType.SANREMO_YOU;
  preparation.connectedPreparationDevice.url = 'http://10.0.0.2';
  preparation.connectedPreparationDevice.customParams = customParams;
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

describe('MachineWrites and MachineLags', () => {
  let saveConnectedDevice: jasmine.Spy;
  let showUndoToast: jasmine.Spy;
  let announceUndone: jasmine.Spy;
  let sheet: { data?: unknown; role?: string };
  let create: jasmine.Spy;
  let baristaShots: unknown[];

  beforeEach(() => {
    baristaShots = [];
    saveConnectedDevice = jasmine
      .createSpy('saveConnectedDevice')
      .and.resolveTo(true);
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
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: PreparationCommands, useValue: { saveConnectedDevice } },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        { provide: UIToast, useValue: { showUndoToast, announceUndone } },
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
    return (saveConnectedDevice.calls.all().at(call).args[0] as IPreparation)
      .connectedPreparationDevice;
  }

  it('stores one setting and keeps the others', async () => {
    const writes = TestBed.inject(MachineWrites);

    await writes.param(method({ apiVersion: 'V2', a: 1 }), 'apiVersion', 'V1');

    expect(stored().customParams).toEqual({ apiVersion: 'V1', a: 1 });
  });

  it('resets a lag and stores the value before on Undo', async () => {
    showUndoToast.and.resolveTo(true);
    spyOn(Date, 'now').and.returnValue(1_700_000_000_900);
    const writes = TestBed.inject(MachineWrites);

    await writes.resetLag(
      method({ residualLagTimeP1: 0.7 }),
      'residualLagTimeP1',
      0.9,
      {
        key: 'UNDO_KEY',
        params: { seconds: '0,90 s' },
      },
    );

    expect(stored(0).customParams.residualLagTimeP1).toBe(0.9);
    // From now on the card reads only the shots after this reset.
    expect(stored(0).customParams.residualLagTimeP1SetAt).toBe(1_700_000_000);
    expect(stored(1).customParams.residualLagTimeP1).toBe(0.7);
    expect(stored(1).customParams.residualLagTimeP1SetAt).toBeUndefined();
    expect(announceUndone).toHaveBeenCalled();
  });

  it('offers no Undo for a reset that was not stored', async () => {
    saveConnectedDevice.and.resolveTo(false);
    const writes = TestBed.inject(MachineWrites);

    await writes.resetLag(method({}), 'residualLagTimeP1', 0.9, {
      key: 'UNDO_KEY',
      params: {},
    });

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

  it('reads the lags of a machine and stores what their sheet answers', async () => {
    const lags = TestBed.inject(MachineLags);
    const preparation = method({ residualLagTime: 0 });
    const shown = lags.of(preparation);
    expect(shown.length).toBe(5);

    sheet = { data: { set: 1.1 }, role: SHEET_DONE };
    await lags.open(preparation, shown[4], true);

    expect(create.calls.mostRecent().args[0].component).toBe(
      MachineLagSheetComponent,
    );
    // A dialog on a tablet: no breakpoints of a sheet.
    expect(create.calls.mostRecent().args[0].breakpoints).toBeUndefined();
    expect(stored().customParams.residualLagTime).toBe(1.1);
    expect(stored().customParams.residualLagTimeSetAt).toBeUndefined();

    sheet = { data: 'reset', role: SHEET_DONE };
    await lags.open(preparation, shown[1], false);
    expect(stored().customParams.residualLagTimeP2).toBe(0.9);

    sheet = { role: 'cancel' };
    const before = saveConnectedDevice.calls.count();
    await lags.open(preparation, shown[1], false);
    expect(saveConnectedDevice.calls.count()).toBe(before);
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

    const shown = TestBed.inject(MachineLags).of(method({}));

    expect(shown[0].entry.misses).toEqual([0.2, 0.2, 0.2, 0.2, 0.2]);
    expect(shown[0].entry.summary.state).toBe('settled');
    expect(shown[1].entry.summary.state).toBe('learning');
  });
});
