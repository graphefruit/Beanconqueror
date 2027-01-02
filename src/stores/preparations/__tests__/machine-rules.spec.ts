import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { IConnectedPreparationDevice } from '../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { countedReads } from '../../../test-utils/counted-reads';
import { lagShotsOf } from '../lag-rules';
import {
  addressProblem,
  baristaStops,
  chosenMachineSettings,
  connectionFor,
  disconnectedConnection,
  forgottenConnection,
  lagEntries,
  machineChoices,
  machineOfType,
  machinePageSections,
  machineReport,
  machineSettingsOf,
  machineStand,
  powerOutdated,
  sanremoLag,
  secondsText,
  stopEntries,
  withLag,
  withLearnedLag,
  withParams,
  withStop,
  wizardSteps,
} from '../machine-rules';

function device(
  type: PreparationDeviceType,
  customParams: Record<string, unknown> = {},
  more: Partial<IConnectedPreparationDevice> = {},
): IConnectedPreparationDevice {
  return {
    type,
    url: '',
    bluetoothId: '',
    bluetoothName: '',
    customParams,
    ...more,
  };
}

function shot(
  program: string,
  target: number,
  weight: number,
  at: number,
): Record<string, unknown> {
  return {
    config: { uuid: `b${at}`, unix_timestamp: at },
    method_of_preparation: 'm1',
    pressure_profile: program,
    desired_beverage_quantity: target,
    brew_beverage_quantity: weight,
    stopped_by_weight: true,
  };
}

describe('machineReport', () => {
  it('expects values only of a machine that answers with them on the Wi-Fi', () => {
    expect(machineReport(PreparationDeviceType.MOVE2)).toBe('link');
    expect(machineReport(PreparationDeviceType.SANREMO_YOU)).toBe('values');
    expect(machineReport(PreparationDeviceType.XENIA)).toBe('values');
    expect(machineReport(PreparationDeviceType.METICULOUS)).toBe('profiles');
    expect(machineReport(PreparationDeviceType.GAGGIUINO)).toBe('shot');
  });
});

describe('machineChoices', () => {
  it('offers the machines in the order of the wizard', () => {
    expect(machineChoices({ SANREMO_YOU: true, MOVE2: true })).toEqual([
      PreparationDeviceType.SANREMO_YOU,
      PreparationDeviceType.MOVE2,
      PreparationDeviceType.METICULOUS,
      PreparationDeviceType.XENIA,
      PreparationDeviceType.GAGGIUINO,
      PreparationDeviceType.GAGGIMATE,
    ]);
  });

  it('leaves out the machines behind a feature switch that is off', () => {
    expect(machineChoices({ SANREMO_YOU: false, MOVE2: false })).toEqual([
      PreparationDeviceType.METICULOUS,
      PreparationDeviceType.XENIA,
      PreparationDeviceType.GAGGIUINO,
      PreparationDeviceType.GAGGIMATE,
    ]);
  });
});

describe('machineOfType', () => {
  it('names the machine a method type is', () => {
    expect(machineOfType('SANREMO_YOU')).toBe(
      PreparationDeviceType.SANREMO_YOU,
    );
    expect(machineOfType('GAGGIUINO')).toBe(PreparationDeviceType.GAGGIUINO);
  });

  it('is undefined for a method that is no machine', () => {
    expect(machineOfType('V60')).toBeUndefined();
  });
});

describe('wizardSteps', () => {
  it('starts with choosing the machine', () => {
    expect(wizardSteps(undefined)).toEqual(['choose', 'connect', 'done']);
  });

  it('skips the choice when the type of the method is the machine', () => {
    expect(wizardSteps(PreparationDeviceType.MOVE2)).toEqual([
      'connect',
      'done',
    ]);
  });
});

describe('addressProblem', () => {
  it('takes an IP address, a name or a full URL', () => {
    expect(addressProblem('192.168.178.40')).toBeUndefined();
    expect(addressProblem('xenia.local')).toBeUndefined();
    expect(addressProblem('http://192.168.178.40:8080/')).toBeUndefined();
  });

  it('finds an empty or half typed address incomplete', () => {
    expect(addressProblem('')).toBe('incomplete');
    expect(addressProblem('   ')).toBe('incomplete');
    expect(addressProblem('http://')).toBe('incomplete');
    expect(addressProblem('192.168.')).toBe('incomplete');
    expect(addressProblem('192.168.178')).toBe('incomplete');
    expect(addressProblem('.local')).toBe('incomplete');
  });
});

describe('connectionFor', () => {
  it('starts a new machine with its own settings and completes its address', () => {
    const connection = connectionFor(
      device(PreparationDeviceType.NONE),
      PreparationDeviceType.XENIA,
      { url: '192.168.178.40/' },
    );

    expect(connection.type).toBe(PreparationDeviceType.XENIA);
    expect(connection.url).toBe('http://192.168.178.40');
    expect(connection.customParams.apiVersion).toBe('V2');
    expect(connection.customParams.residualLagTime).toBe(1.35);
  });

  it('starts new brews of a new machine per bean', () => {
    const connection = connectionFor(
      device(PreparationDeviceType.NONE),
      PreparationDeviceType.SANREMO_YOU,
      { url: '10.0.0.2' },
    );

    expect(connection.customParams.stopWeightStart).toBe('bean');
    expect(
      connectionFor(
        device(PreparationDeviceType.NONE),
        PreparationDeviceType.METICULOUS,
        { url: '10.0.0.2' },
      ).customParams.stopWeightStart,
    ).toBeUndefined();
  });

  it('gives a machine connected again no start it never stored', () => {
    // It started from the last brew so far; nothing changes silently.
    const forgotten = forgottenConnection(
      device(PreparationDeviceType.MOVE2, { residualLagTime: 0.6 }),
    );

    expect(
      connectionFor(forgotten, PreparationDeviceType.MOVE2, {}).customParams
        .stopWeightStart,
    ).toBeUndefined();
  });

  it('keeps the lag of the same machine after it was forgotten', () => {
    const forgotten = forgottenConnection(
      device(PreparationDeviceType.SANREMO_YOU, {
        residualLagTimeP1: 0.75,
        residualLagTime: 1.1,
      }),
    );

    const connection = connectionFor(
      forgotten,
      PreparationDeviceType.SANREMO_YOU,
      { url: '10.0.0.2' },
    );

    expect(connection.customParams.residualLagTimeP1).toBe(0.75);
    expect(connection.customParams.residualLagTime).toBe(1.1);
    expect(connection.customParams.residualLagTimeP2).toBe(0.9);
    expect(connection.customParams.machine).toBeUndefined();
  });

  it('gives a forgotten lag to no other machine', () => {
    const forgotten = forgottenConnection(
      device(PreparationDeviceType.SANREMO_YOU, { residualLagTime: 1.1 }),
    );

    expect(
      connectionFor(forgotten, PreparationDeviceType.MOVE2, {}).customParams
        .residualLagTime,
    ).toBe(0.9);
  });

  it('does not take the settings of another machine', () => {
    const xenia = device(PreparationDeviceType.XENIA, {
      residualLagTime: 1.35,
      apiVersion: 'V1',
    });

    const connection = connectionFor(xenia, PreparationDeviceType.MOVE2, {
      bluetoothId: 'AA',
      bluetoothName: 'MOVE2',
    });

    // A new Move 2 starts with the value of its device, as today.
    expect(connection.customParams.residualLagTime).toBe(0.9);
    expect(connection.customParams.apiVersion).toBeUndefined();
    expect(connection.bluetoothId).toBe('AA');
    expect(connection.bluetoothName).toBe('MOVE2');
    expect(connection.url).toBe('');
  });

  it('does not change the connection it starts from', () => {
    const before = device(PreparationDeviceType.NONE, { residualLagTime: 1 });

    connectionFor(before, PreparationDeviceType.MOVE2, {});

    expect(before.customParams).toEqual({ residualLagTime: 1 });
    expect(before.type).toBe(PreparationDeviceType.NONE);
  });
});

describe('disconnectedConnection and forgottenConnection', () => {
  const sanremo = device(
    PreparationDeviceType.SANREMO_YOU,
    { residualLagTimeP1: 0.8 },
    { url: 'http://10.0.0.2' },
  );

  it('disconnects and keeps address and lag', () => {
    expect(disconnectedConnection(sanremo)).toEqual(
      device(
        PreparationDeviceType.NONE,
        { residualLagTimeP1: 0.8, machine: PreparationDeviceType.SANREMO_YOU },
        { url: 'http://10.0.0.2' },
      ),
    );
    expect(sanremo.type).toBe(PreparationDeviceType.SANREMO_YOU);
  });

  it('forgets the address and the Bluetooth ID, but keeps the lag', () => {
    const move = device(
      PreparationDeviceType.MOVE2,
      { residualLagTime: 0.7 },
      { bluetoothId: 'AA', bluetoothName: 'MOVE2' },
    );

    expect(forgottenConnection(move)).toEqual(
      device(PreparationDeviceType.NONE, {
        residualLagTime: 0.7,
        machine: PreparationDeviceType.MOVE2,
      }),
    );
    expect(forgottenConnection(sanremo).url).toBe('');
  });
});

describe('machineSettingsOf', () => {
  it('starts the choice from the current settings', () => {
    expect(
      machineSettingsOf({
        scale_id: 'S1',
        wake_lock: true,
        bluetooth_scale_stay_connected: false,
        bluetooth_scale_espresso_stop_on_no_weight_change: false,
      } as ISettings),
    ).toEqual({
      wakeLock: true,
      stayConnected: false,
      stopOnNoWeightChange: false,
    });
  });
});

describe('chosenMachineSettings', () => {
  const current = {
    scale_id: 'S1',
    wake_lock: true,
    bluetooth_scale_stay_connected: false,
    bluetooth_scale_espresso_stop_on_no_weight_change: false,
  } as ISettings;

  it('changes nothing when the choice is left as it started', () => {
    expect(chosenMachineSettings(machineSettingsOf(current), current)).toEqual(
      {},
    );
  });

  it('stores only what the user switched, on or off', () => {
    expect(
      chosenMachineSettings(
        { wakeLock: false, stayConnected: true, stopOnNoWeightChange: false },
        current,
      ),
    ).toEqual({ wake_lock: false, bluetooth_scale_stay_connected: true });
  });
});

describe('machinePageSections', () => {
  it('gives every machine the sections of its page', () => {
    expect(machinePageSections(PreparationDeviceType.SANREMO_YOU)).toEqual({
      link: 'wifi',
      address: true,
      stop: true,
      foot: 'SANREMO_MACHINE_THIS_DEVICE',
    });
    expect(machinePageSections(PreparationDeviceType.MOVE2)).toEqual({
      link: 'bluetooth',
      address: false,
      stop: true,
      foot: 'PREPARATION_MACHINE_THIS_DEVICE',
    });
    expect(machinePageSections(PreparationDeviceType.XENIA).stop).toBeTrue();
    expect(machinePageSections(PreparationDeviceType.GAGGIMATE)).toEqual({
      link: 'import',
      address: true,
      stop: false,
      foot: 'PREPARATION_MACHINE_THIS_DEVICE',
    });
    // The Meticulous stops by its profile, not the app.
    expect(machinePageSections(PreparationDeviceType.METICULOUS).stop).toBe(
      false,
    );
  });
});

describe('lagEntries', () => {
  it('offers no reset for a lag nobody changed, on every machine', () => {
    for (const type of [
      PreparationDeviceType.MOVE2,
      PreparationDeviceType.XENIA,
      PreparationDeviceType.SANREMO_YOU,
    ]) {
      const connection = connectionFor(
        device(PreparationDeviceType.NONE, {}),
        type,
        {
          bluetoothId: 'id',
          url: 'http://machine',
        },
      );
      for (const entry of lagEntries(connection, [], 'm1')) {
        expect(entry.seconds)
          .withContext(`${type} ${entry.key}`)
          .toBe(entry.reset);
      }
    }
  });

  it('reads every program of a Sanremo YOU from its barista shots', () => {
    const shots = [
      shot('P1', 36, 36.2, 1),
      shot('P1', 36, 35.9, 2),
      shot('P1', 36, 36.1, 3),
      shot('P1', 36, 36, 4),
      shot('P1', 36, 36.3, 5),
      shot('P2', 40, 41, 6),
    ];
    const entries = lagEntries(
      device(PreparationDeviceType.SANREMO_YOU, {
        residualLagTimeP1: 0.85,
        residualLagTimeP2: 0,
        residualLagTime: 0,
      }),
      shots,
      'm1',
    );

    expect(entries.map((entry) => `${entry.mode} ${entry.key}`)).toEqual([
      'barista P1',
      'barista P2',
      'barista P3',
      'barista M',
      'brew P1',
      'brew P2',
      'brew P3',
      'brew M',
    ]);
    expect(entries[0]).toEqual(
      jasmine.objectContaining({
        param: 'residualLagTimeP1',
        seconds: 0.85,
        reset: 0.9,
        learned: true,
        misses: [0.2, -0.1, 0.1, 0, 0.3],
      }),
    );
    expect(entries[0].summary.state).toBe('settled');
    // A program reads its stored 0 as it is, as the machine does.
    expect(entries[1].seconds).toBe(0);
    expect(entries[1].summary.state).toBe('learning');
    expect(entries[2].seconds).toBe(0.9);
    // New brews have their own lag per program, which until it is set is
    // the one value of the brew form, 0.9 for 0 as the machine reads it.
    expect(entries[4]).toEqual(
      jasmine.objectContaining({
        param: 'brewResidualLagTimeP1',
        seconds: 0.9,
        learned: false,
        misses: [],
      }),
    );
    expect(entries[4].summary.state).toBe('fixed');
  });

  it('gives a new brew on a Sanremo program its own lag once it is set', () => {
    const entries = lagEntries(
      device(PreparationDeviceType.SANREMO_YOU, {
        residualLagTime: 1.1,
        brewResidualLagTimeP2: 0.7,
      }),
      [],
      'm1',
    ).filter((entry) => entry.mode === 'brew');

    expect(entries.map((entry) => entry.seconds)).toEqual([1.1, 0.7, 1.1, 1.1]);
  });

  it('reads a program only from the shots since its lag was last set', () => {
    const shots = [shot('P1', 36, 22, 1), shot('P1', 36, 36.2, 5)];
    const [p1] = lagEntries(
      device(PreparationDeviceType.SANREMO_YOU, {
        residualLagTimeP1: 0.9,
        residualLagTimeP1SetAt: 5,
      }),
      shots,
      'm1',
    );

    expect(p1.misses).toEqual([0.2]);
    expect(p1.summary.shots).toBe(1);
  });

  it('shows the lag of a Move 2 as set by the user, without shots', () => {
    // A brew of the Move 2 does not keep whether its weight stopped it.
    const entries = lagEntries(
      device(PreparationDeviceType.MOVE2, { residualLagTime: 0.6 }),
      [shot('', 36, 36.4, 1)],
      'm1',
    );

    expect(entries).toEqual([
      jasmine.objectContaining({
        key: 'single',
        param: 'residualLagTime',
        seconds: 0.6,
        reset: 0.9,
        min: 0.1,
        learned: false,
        misses: [],
      }),
    ]);
    expect(entries[0].summary.state).toBe('fixed');
  });

  it('falls back to the value of the machine where none is set', () => {
    expect(
      lagEntries(device(PreparationDeviceType.MOVE2, {}), [], 'm1')[0].seconds,
    ).toBe(0.9);
    expect(
      lagEntries(device(PreparationDeviceType.XENIA, {}), [], 'm1')[0],
    ).toEqual(
      jasmine.objectContaining({
        key: 'single',
        mode: 'brew',
        seconds: 1.35,
        reset: 1.35,
      }),
    );
  });

  it('has no lag for a machine that only imports', () => {
    expect(
      lagEntries(device(PreparationDeviceType.GAGGIMATE), [], 'm1'),
    ).toEqual([]);
  });
});

describe('sanremoLag', () => {
  const params = {
    residualLagTime: 1.1,
    brewResidualLagTimeP2: 0.7,
    residualLagTimeP1: 0.4,
  };

  it('is as it is set for a new brew, by the value for all programs where one has none', () => {
    expect(sanremoLag(params, 'P2', false)).toBe(0.7);
    expect(sanremoLag(params, 'P1', false)).toBe(1.1);
    expect(sanremoLag(params, 'single', false)).toBe(1.1);
  });

  it('is as the barista mode has learned it, and for a place, which learns none, as in a new brew', () => {
    expect(sanremoLag(params, 'P1', true)).toBe(0.4);
    expect(sanremoLag(params, 'P2', true)).toBe(0.9);
    expect(sanremoLag(params, 'single', true)).toBe(1.1);
  });
});

describe('stopEntries', () => {
  it('gives each program of a Sanremo YOU its weight in both modes', () => {
    const entries = stopEntries(
      device(PreparationDeviceType.SANREMO_YOU, {
        stopAtWeightP1: 36,
        brewStopAtWeightP1: 38,
        residualLagTimeP1: 0.85,
      }),
      [],
      'm1',
    );

    expect(entries.length).toBe(8);
    expect(entries[0]).toEqual(
      jasmine.objectContaining({
        mode: 'barista',
        program: 'P1',
        weightParam: 'stopAtWeightP1',
        weight: 36,
      }),
    );
    expect(entries[0].lag.seconds).toBe(0.85);
    expect(entries[4]).toEqual(
      jasmine.objectContaining({
        mode: 'brew',
        program: 'P1',
        weightParam: 'brewStopAtWeightP1',
        weight: 38,
      }),
    );
    expect(entries[5].weight).toBe(0);
    expect(entries[0].brewByWeight).toBeUndefined();
  });

  it('gives a Xenia its "Brew by weight"', () => {
    const [xenia] = stopEntries(
      device(PreparationDeviceType.XENIA, { brewByWeightActive: true }),
      [],
      'm1',
    );

    expect(xenia.weightParam).toBe('brewStopAtWeight');
    expect(xenia.brewByWeight).toBe(true);
  });

  it('walks once through the barista shots for all programs together', () => {
    const { list, reads } = countedReads([
      shot('P1', 36, 36.4, 1),
      shot('P2', 40, 41, 2),
      shot('M', 36, 35.9, 3),
    ]);
    const sanremo = device(PreparationDeviceType.SANREMO_YOU);

    const misses = stopEntries(sanremo, list, 'm1').flatMap(
      ({ lag }) => lag.misses,
    );

    expect(misses).toEqual([0.4, 1, -0.1]);
    expect(reads()).toBe(3);
  });

  it('gives those of the barista mode alone from what its shots have told', () => {
    const sanremo = device(PreparationDeviceType.SANREMO_YOU, {
      stopAtWeightP1: 36,
      residualLagTimeP1: 0.85,
      residualLagTimeP1SetAt: 2,
    });
    const shots = [
      shot('P1', 36, 38, 1),
      shot('P1', 36, 36.2, 2),
      shot('P2', 40, 41, 3),
    ];

    const stops = baristaStops(sanremo, lagShotsOf(shots, 'm1'));

    expect(stops.map(({ lag }) => lag.misses)).toEqual([[0.2], [1], [], []]);
    expect(stops).toEqual(stopEntries(sanremo, shots, 'm1').slice(0, 4));
  });
});

describe('withStop', () => {
  const sanremo = device(PreparationDeviceType.SANREMO_YOU, {
    stopAtWeightP1: 36,
    residualLagTimeP1: 0.85,
  });
  const [barista] = stopEntries(sanremo, [], 'm1');
  const brew = stopEntries(sanremo, [], 'm1')[4];

  it('writes nothing when nothing changed', () => {
    expect(
      withStop(sanremo, barista, { weight: 36, lag: 0.85 }, 1700),
    ).toBeUndefined();
  });

  it('writes only the weight, to one decimal, and keeps the rest', () => {
    const after = withStop(
      sanremo,
      barista,
      { weight: 36.54, lag: 0.85 },
      1700,
    );

    expect(after?.customParams).toEqual({
      stopAtWeightP1: 36.5,
      residualLagTimeP1: 0.85,
    });
  });

  it('writes a changed lag of a new brew without touching the form value', () => {
    const after = withStop(sanremo, brew, { weight: 0, lag: 1.2 }, 1700);

    expect(after?.customParams).toEqual({
      stopAtWeightP1: 36,
      residualLagTimeP1: 0.85,
      brewResidualLagTimeP1: 1.2,
    });
  });

  it('switches off as 0 and leaves the "Brew by weight" of a Xenia to its switch', () => {
    const xeniaDevice = device(PreparationDeviceType.XENIA, {
      brewStopAtWeight: 36,
      brewByWeightActive: true,
    });
    const [xenia] = stopEntries(xeniaDevice, [], 'm1');

    expect(
      withStop(xeniaDevice, xenia, { weight: 0, lag: 1.35 }, 1700)
        ?.customParams,
    ).toEqual({ brewStopAtWeight: 0, brewByWeightActive: true });
  });

  it('does not change the connection it starts from', () => {
    withStop(sanremo, barista, { weight: 40, lag: 1 }, 1700);

    expect(sanremo.customParams).toEqual({
      stopAtWeightP1: 36,
      residualLagTimeP1: 0.85,
    });
  });
});

describe('withParams', () => {
  it('sets the given settings and keeps the others and the connection', () => {
    const before = device(
      PreparationDeviceType.SANREMO_YOU,
      { stopAtWeightP1: 36, stopAtWeightP2: 40 },
      { url: 'http://10.0.0.2' },
    );

    expect(
      withParams(before, { stopAtWeightP2: 44, residualLagTimeP1: 0.8 }),
    ).toEqual({
      ...before,
      customParams: {
        stopAtWeightP1: 36,
        stopAtWeightP2: 44,
        residualLagTimeP1: 0.8,
      },
    });
    expect(before.customParams).toEqual({
      stopAtWeightP1: 36,
      stopAtWeightP2: 40,
    });
  });

  it('starts the settings of a machine that has none stored', () => {
    expect(
      withParams(device(PreparationDeviceType.XENIA, undefined), {
        apiVersion: 'V2',
      }).customParams,
    ).toEqual({ apiVersion: 'V2' });
  });
});

describe('withLag', () => {
  it('sets one lag to two decimals with when it was set and keeps the rest', () => {
    const before = device(PreparationDeviceType.SANREMO_YOU, {
      residualLagTimeP1: 0.9,
      residualLagTimeP2: 0.8,
    });

    const after = withLag(before, 'residualLagTimeP2', 1.0500000001, 1700);

    expect(after.customParams).toEqual({
      residualLagTimeP1: 0.9,
      residualLagTimeP2: 1.05,
      residualLagTimeP2SetAt: 1700,
    });
    expect(before.customParams.residualLagTimeP2).toBe(0.8);
  });

  it('keeps no time for a lag nothing learns from shots', () => {
    // Only the programs of a Sanremo YOU read their shots since the lag was set.
    for (const type of [
      PreparationDeviceType.SANREMO_YOU,
      PreparationDeviceType.MOVE2,
      PreparationDeviceType.XENIA,
    ]) {
      expect(
        withLag(device(type), 'residualLagTime', 1.1, 1700).customParams,
      ).toEqual({ residualLagTime: 1.1 });
    }
  });
});

describe('withLearnedLag', () => {
  const sanremo = (params: Record<string, unknown>) =>
    device(PreparationDeviceType.SANREMO_YOU, params);
  const learned = (params: Record<string, unknown>, program = 2) =>
    withLearnedLag(sanremo(params), program, { used: 0.9, lag: 1.1 })
      .customParams as Record<string, unknown>;

  it('sets the lag of the program alone, and not when', () => {
    const params = {
      stopAtWeightP2: 40,
      residualLagTimeP1: 0.7,
      residualLagTimeP2: 0.9,
      residualLagTimeP2SetAt: 1700,
    };

    expect(learned(params)).toEqual({ ...params, residualLagTimeP2: 1.1 });
  });

  it('starts from the lag of the machine for a program that has none yet', () => {
    expect(learned({})).toEqual({ residualLagTimeP2: 1.1 });
  });

  it('leaves a lag that is no longer the one the shot ran with', () => {
    const params = { residualLagTimeP2: 0.95 };

    expect(learned(params)).toEqual(params);
  });

  it('changes nothing for a shot of no program', () => {
    expect(learned({ residualLagTimeP1: 0.9 }, 0)).toEqual({
      residualLagTimeP1: 0.9,
    });
  });
});

describe('secondsText', () => {
  it('writes seconds with two decimals in the language of the app', () => {
    expect(secondsText(0.9, 'de')).toBe('0,90 s');
    expect(secondsText(1.35, 'en')).toBe('1.35 s');
  });

  it('writes seconds for an app language with a region, as Traditional Chinese', () => {
    expect(secondsText(0.9, 'zh_TW')).toBe('0.90\u00a0s');
  });
});

describe('powerOutdated', () => {
  it('reads the power again when the machine answers or stops answering otherwise', () => {
    expect(powerOutdated('offline', true)).toBeTrue();
    expect(powerOutdated('on', true)).toBeFalse();
    expect(powerOutdated('off', true)).toBeFalse();
    expect(powerOutdated('on', false)).toBeTrue();
    expect(powerOutdated('off', false)).toBeTrue();
    expect(powerOutdated('offline', false)).toBeFalse();
    expect(powerOutdated('checking', true)).toBeFalse();
    expect(powerOutdated('checking', false)).toBeFalse();
  });
});

describe('machineStand', () => {
  const stand = (
    type: PreparationDeviceType,
    known: Partial<Parameters<typeof machineStand>[1]> = {},
    params = {},
  ) =>
    machineStand(device(type, params), {
      power: 'checking',
      isBlocked: false,
      ...known,
    });
  const YOU = PreparationDeviceType.SANREMO_YOU;

  it('offers what comes next for a machine that can be switched', () => {
    expect(stand(YOU, { power: 'off' })).toEqual({
      state: 'PREPARATION_MACHINE_STATE_STANDBY',
      isOn: false,
      button: { label: 'MACHINE_POWER_ON', action: 'on', isMain: true },
    });
    const on = stand(YOU, { power: 'on' });
    expect(on.isOn).toBeTrue();
    expect(on.button).toEqual({
      label: 'MACHINE_POWER_STANDBY',
      action: 'off',
      isMain: false,
    });
    expect(stand(YOU, { power: 'offline' }).button?.action).toBe('retry');
  });

  it('keeps the place of the button while it asks', () => {
    expect(stand(YOU).button).toEqual({
      label: 'SANREMO_MACHINE_READING',
      isMain: false,
    });
  });

  it('says that the phone refuses the Wi-Fi, whatever was known before', () => {
    const blocked = stand(PreparationDeviceType.XENIA, {
      power: 'on',
      isBlocked: true,
    });
    expect(blocked.state).toBe('MACHINE_STOP.STATE_NO_ACCESS');
    expect(blocked.isOn).toBeFalse();
    expect(blocked.button?.action).toBe('retry');
    expect(
      stand(PreparationDeviceType.METICULOUS, {
        answers: true,
        isBlocked: true,
      }),
    ).toEqual(
      jasmine.objectContaining({
        state: 'MACHINE_STOP.STATE_NO_ACCESS',
        isOn: false,
      }),
    );
  });

  it('says of a Move 2 whether a brew holds it, never that it is away', () => {
    expect(stand(PreparationDeviceType.MOVE2)).toEqual({
      state: 'PREPARATION_MACHINE_STATE_SAVED',
      isOn: false,
      note: 'MACHINE_PAGE.CONNECTS_ITSELF',
    });
    expect(stand(PreparationDeviceType.MOVE2, { isHeld: true })).toEqual({
      state: 'MACHINE_PAGE.CONNECTED',
      isOn: true,
      note: 'MACHINE_PAGE.HELD_BY_BREW',
    });
  });

  it('follows the answer of a Meticulous', () => {
    const states = [undefined, true, false].map(
      (answers) => stand(PreparationDeviceType.METICULOUS, { answers }).state,
    );
    expect(states).toEqual([
      'PREPARATION_MACHINE_STATE_CHECKING',
      'MACHINE_PAGE.REACHABLE',
      'PREPARATION_MACHINE_STATE_OFFLINE',
    ]);
  });

  it('says when the app talks to a machine that it does not ask', () => {
    for (const type of [
      PreparationDeviceType.GAGGIMATE,
      PreparationDeviceType.GAGGIUINO,
    ]) {
      expect(stand(type)).toEqual({
        state: 'PREPARATION_MACHINE_STATE_SAVED',
        isOn: false,
        note: 'MACHINE_PAGE.IMPORTS_IN_BREW',
      });
    }
    expect(
      stand(PreparationDeviceType.XENIA, {}, { apiVersion: 'V1' }).note,
    ).toBe('MACHINE_PAGE.NEEDS_V2');
  });
});
