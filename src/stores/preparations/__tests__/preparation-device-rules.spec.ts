import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { ConnectedPreparationDevice } from '../../../classes/preparationDevice/connectedPreparationDevice';
import { GaggimateParams } from '../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { MeticulousParams } from '../../../classes/preparationDevice/meticulous/meticulousDevice';
import { Move2Params } from '../../../classes/preparationDevice/move2/move2Device';
import { SanremoYOUParams } from '../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaParams } from '../../../classes/preparationDevice/xenia/xeniaDevice';
import { IConnectedPreparationDevice } from '../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import {
  completedConnection,
  deviceParams,
  initialConnection,
  machinePowerMenu,
  normalizeDeviceUrl,
  switchesMachinePower,
  turnOnMachineSettings,
  xeniaPower,
} from '../preparation-device-rules';

function device(
  type: PreparationDeviceType,
  fields: Partial<IConnectedPreparationDevice> = {},
): IConnectedPreparationDevice {
  return { ...new ConnectedPreparationDevice(), type, ...fields };
}

describe('preparation device rules', () => {
  it('gives each device its own new settings', () => {
    const plain = (value: object): Record<string, unknown> =>
      JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
    expect(deviceParams(PreparationDeviceType.METICULOUS)).toEqual(
      plain(new MeticulousParams()),
    );
    expect(deviceParams(PreparationDeviceType.XENIA)).toEqual(
      plain(new XeniaParams()),
    );
    expect(deviceParams(PreparationDeviceType.SANREMO_YOU)).toEqual(
      plain(new SanremoYOUParams()),
    );
    expect(deviceParams(PreparationDeviceType.MOVE2)).toEqual(
      plain(new Move2Params()),
    );
    expect(deviceParams(PreparationDeviceType.GAGGIMATE)).toEqual(
      plain(new GaggimateParams()),
    );
    expect(deviceParams(PreparationDeviceType.GAGGIUINO)).toEqual({});
    expect(deviceParams(PreparationDeviceType.NONE)).toEqual({});
    expect(deviceParams(PreparationDeviceType.XENIA)).not.toBe(
      deviceParams(PreparationDeviceType.XENIA),
    );
  });

  it('offers a machine without a device its own machine', () => {
    const none = device(PreparationDeviceType.NONE);
    for (const type of [
      'METICULOUS',
      'XENIA',
      'SANREMO_YOU',
      'MOVE2',
      'GAGGIMATE',
    ]) {
      const initial = initialConnection(type, none);
      expect(initial.type).toBe(type as PreparationDeviceType);
      expect(initial.customParams).toEqual(
        deviceParams(type as PreparationDeviceType),
      );
    }
    expect(none.type).toBe(PreparationDeviceType.NONE);
  });

  it('keeps any other connection as it is, as a copy', () => {
    const none = device(PreparationDeviceType.NONE);
    // A Gaggiuino has always started without a device.
    expect(initialConnection('GAGGIUINO', none)).toEqual(none);
    expect(initialConnection('V60', none)).toEqual(none);
    const xenia = device(PreparationDeviceType.XENIA, {
      url: 'http://a',
      customParams: { apiVersion: 'V1' },
    });
    const initial = initialConnection('METICULOUS', xenia);
    expect(initial).toEqual(xenia);
    expect(initial.customParams).not.toBe(xenia.customParams);
  });

  it('completes an address', () => {
    expect(normalizeDeviceUrl(undefined)).toBe('');
    expect(normalizeDeviceUrl('')).toBe('');
    expect(normalizeDeviceUrl(' 192.168.1.20/ ')).toBe('http://192.168.1.20');
    expect(normalizeDeviceUrl('https://machine.local//')).toBe(
      'https://machine.local',
    );
    expect(normalizeDeviceUrl('WS://machine')).toBe('WS://machine');
    expect(normalizeDeviceUrl('http:/')).toBe('');
    expect(normalizeDeviceUrl('wss:')).toBe('');
  });

  it('completes a Xenia with its address and settings', () => {
    expect(
      completedConnection(device(PreparationDeviceType.XENIA, { url: '  ' })),
    ).toEqual(
      device(PreparationDeviceType.XENIA, {
        url: 'http://xenia.local',
        customParams: { apiVersion: 'V2', residualLagTime: 1.35 },
      }),
    );
    const set = device(PreparationDeviceType.XENIA, {
      url: '10.0.0.2/',
      customParams: { apiVersion: 'V1', residualLagTime: 0.4 },
    });
    expect(completedConnection(set)).toEqual({
      ...set,
      url: 'http://10.0.0.2',
    });
    expect(set.url).toBe('10.0.0.2/');
  });

  it('completes the address of the machines on the network', () => {
    for (const type of [
      PreparationDeviceType.METICULOUS,
      PreparationDeviceType.SANREMO_YOU,
      PreparationDeviceType.GAGGIUINO,
    ]) {
      expect(completedConnection(device(type, { url: ' machine/ ' })).url).toBe(
        'http://machine',
      );
    }
    expect(
      completedConnection(
        device(PreparationDeviceType.GAGGIMATE, {
          url: 'gaggimate.local',
          customParams: { latestShotsToImport: 0 },
        }),
      ),
    ).toEqual(
      device(PreparationDeviceType.GAGGIMATE, {
        url: 'http://gaggimate.local',
        customParams: { latestShotsToImport: 1 },
      }),
    );
    expect(
      completedConnection(
        device(PreparationDeviceType.GAGGIMATE, {
          customParams: { latestShotsToImport: 5 },
        }),
      ).customParams,
    ).toEqual({ latestShotsToImport: 5 });
  });

  it('completes a Move 2 without touching its address', () => {
    expect(
      completedConnection(
        device(PreparationDeviceType.MOVE2, {
          url: ' x/ ',
          bluetoothId: 'AA:BB',
          customParams: {},
        }),
      ),
    ).toEqual(
      device(PreparationDeviceType.MOVE2, {
        url: 'x/',
        bluetoothId: 'AA:BB',
        customParams: { residualLagTime: 0.5 },
      }),
    );
    expect(
      completedConnection(
        device(PreparationDeviceType.MOVE2, {
          customParams: { residualLagTime: 0.9 },
        }),
      ).customParams,
    ).toEqual({ residualLagTime: 0.9 });
  });

  it('only trims the address without a device', () => {
    expect(
      completedConnection(
        device(PreparationDeviceType.NONE, {
          url: ' a ',
          customParams: undefined,
        }),
      ),
    ).toEqual(
      device(PreparationDeviceType.NONE, { url: 'a', customParams: {} }),
    );
  });

  it('turns on what a machine needs', () => {
    const settings = {
      bluetooth_scale_espresso_stop_on_no_weight_change: false,
      bluetooth_scale_stay_connected: false,
      wake_lock: false,
    };

    turnOnMachineSettings(settings);

    expect(settings).toEqual({
      bluetooth_scale_espresso_stop_on_no_weight_change: true,
      bluetooth_scale_stay_connected: true,
      wake_lock: true,
    });
  });

  it('offers to switch a machine on the network', () => {
    expect(
      switchesMachinePower(device(PreparationDeviceType.SANREMO_YOU)),
    ).toBeTrue();
    expect(
      switchesMachinePower(device(PreparationDeviceType.XENIA)),
    ).toBeTrue();
    for (const type of [
      PreparationDeviceType.NONE,
      PreparationDeviceType.MOVE2,
      PreparationDeviceType.METICULOUS,
    ]) {
      expect(switchesMachinePower(device(type))).toBeFalse();
    }
    expect(switchesMachinePower(undefined)).toBeFalse();
  });

  it('does not offer the switches for a Xenia on the first API, which has none', () => {
    expect(
      switchesMachinePower(
        device(PreparationDeviceType.XENIA, {
          customParams: { apiVersion: 'V1' },
        }),
      ),
    ).toBeFalse();
  });

  it('offers only the switch that changes the state of the machine and tells the state', () => {
    expect(machinePowerMenu('on')).toEqual({
      switchOn: false,
      switchOff: true,
      status: 'MACHINE_IS_ON',
    });
    expect(machinePowerMenu('off')).toEqual({
      switchOn: true,
      switchOff: false,
      status: 'MACHINE_IS_OFF',
    });
  });

  it('offers no switch but tells the state while the machine is asked and when it does not answer', () => {
    expect(machinePowerMenu('checking')).toEqual({
      switchOn: false,
      switchOff: false,
      status: 'MACHINE_POWER_CHECKING',
    });
    expect(machinePowerMenu('offline')).toEqual({
      switchOn: false,
      switchOff: false,
      status: 'MACHINE_OFFLINE',
    });
  });

  it('reads the state of a Xenia from its overview', () => {
    expect(xeniaPower({ MA_STATUS: 1 })).toBe('on');
    expect(xeniaPower({ MA_STATUS: 0 })).toBe('off');
    // 3 is a running script, i.e. a shot: the machine is on.
    expect(xeniaPower({ MA_STATUS: 3 })).toBe('on');
    expect(xeniaPower({ MA_STATUS: 2 })).toBe('on');
    for (const answer of [undefined, null, '', {}, { MA_STATUS: '1' }]) {
      expect(xeniaPower(answer)).toBe('offline');
    }
  });
});
