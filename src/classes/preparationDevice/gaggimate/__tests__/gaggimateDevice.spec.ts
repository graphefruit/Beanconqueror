import { UILog } from '../../../../services/uiLog';
import type { Brew } from '../../../brew/brew';
import type { Preparation } from '../../../preparation/preparation';
import type { Settings } from '../../../settings/settings';
import { PreparationDeviceType } from '../../index';
import { GaggimateDevice } from '../gaggimateDevice';

describe('GaggiMate shot in the brew graph', () => {
  const row = (fields: Record<string, number>) => ({ t: 0, ...fields });

  it('takes pressure, temperature, weight, flow and pump flow of each sample', () => {
    const flow = GaggimateDevice.returnBrewFlowForShotData(
      [row({ t: 1_250, cp: 9.1, ct: 93.4, v: 12.3, vf: 2.1, fl: 3.5 })],
      7,
    );

    expect(flow.pressureFlow[0].actual_pressure).toBe(9.1);
    expect(flow.temperatureFlow[0].actual_temperature).toBe(93.4);
    expect(flow.weight[0].actual_weight).toBe(12.3);
    expect(flow.realtimeFlow[0].flow_value).toBe(2.1);
    expect(flow.waterDispensedFlowSecond[0].actual).toBe(3.5);
    expect(flow.weight[0].timestamp).toBe('00:00:01.250');
  });

  it('takes the estimated weight without a scale, and 0 without both', () => {
    const flow = GaggimateDevice.returnBrewFlowForShotData(
      [row({ ev: 8.4 }), row({})],
      7,
    );

    expect(flow.weight.map((entry) => entry.actual_weight)).toEqual([8.4, 0]);
  });

  it('sums up the water dispensed from pump flow and time before format 7', () => {
    const flow = GaggimateDevice.returnBrewFlowForShotData(
      [
        row({ t: 0, fl: 2 }),
        row({ t: 1_000, fl: 2 }),
        row({ t: 2_500, fl: 4 }),
      ],
      6,
    );

    // 0 s × 2 ml/s, 1 s × 2 ml/s, 1.5 s × 4 ml/s
    expect(flow.waterDispensed.map((entry) => entry.actual)).toEqual([0, 2, 8]);
  });

  it('takes the water pumped from format 7 on, adding it up after it falls back to 0', () => {
    const flow = GaggimateDevice.returnBrewFlowForShotData(
      [10, 20, 30, 0, 5].map((wp) => row({ wp })),
      7,
    );

    expect(flow.waterDispensed.map((entry) => entry.actual)).toEqual([
      10, 20, 30, 30, 35,
    ]);
  });

  it('takes the target temperature that was set for most samples, ignoring unset ones', () => {
    const tt = (values: number[]) =>
      GaggimateDevice.returnTargetTemperatureForShotData(
        values.map((value) => ({ tt: value })),
      );

    expect(tt([0, 0, 0, 0, 92, 93, 93, 94])).toBe(93);
    expect(tt([0, 0])).toBe(0);
    expect(GaggimateDevice.returnTargetTemperatureForShotData(undefined)).toBe(
      0,
    );
  });
});

describe('GaggiMate notes written back after saving a brew', () => {
  const SHOT_ID = 12;
  const SHOT_TIMESTAMP = 1_764_000_000;

  let device: GaggimateDevice;
  let preparation: Preparation;
  let indexEntries: { id: number; timestamp: number; deleted?: boolean }[];
  let storedNotes: Record<string, string | number>;
  let saved: Record<string, string | number> | undefined;
  let logError: jasmine.Spy;
  let fetchSpy: jasmine.Spy;

  /** The shot index (index.bin) with the given shots. */
  function indexFile(): ArrayBuffer {
    const buffer = new ArrayBuffer(32 + indexEntries.length * 128);
    const view = new DataView(buffer);
    view.setUint32(0, 0x58444953, true);
    view.setUint16(4, 1, true);
    view.setUint16(6, 128, true);
    view.setUint32(8, indexEntries.length, true);
    indexEntries.forEach((entry, i) => {
      view.setUint32(32 + i * 128, entry.id, true);
      view.setUint32(32 + i * 128 + 4, entry.timestamp, true);
      view.setUint8(32 + i * 128 + 15, entry.deleted ? 0x03 : 0x01);
    });
    return buffer;
  }

  /** Answers the requests of the GaggiMate websocket. */
  class FakeSocket {
    public onopen: () => void;
    public onmessage: (event: { data: string }) => void;
    public onerror: () => void;
    constructor() {
      setTimeout(() => this.onopen());
    }
    public send(data: string) {
      const request = JSON.parse(data) as {
        tp: string;
        rid: string;
        notes?: Record<string, string | number>;
      };
      const answer =
        request.tp === 'req:history:notes:get'
          ? {
              tp: 'res:history:notes:get',
              rid: request.rid,
              notes: storedNotes,
            }
          : { rid: request.rid, msg: 'Ok' };
      if (request.tp === 'req:history:notes:save') {
        saved = request.notes;
      }
      setTimeout(() => this.onmessage({ data: JSON.stringify(answer) }));
    }
    public close() {
      // Nothing to release.
    }
  }

  function brew(fields: Record<string, unknown> = {}): Brew {
    return {
      rating: 4,
      grind_weight: 18,
      grind_size: ' 2.5 ',
      note: 'sweet',
      getBeans: () => [{ name: 'Kenya' }, { name: ' ' }, { name: 'Brazil' }],
      preparationDeviceBrew: {
        type: PreparationDeviceType.GAGGIMATE,
        params: { shotId: SHOT_ID, shotTimestamp: SHOT_TIMESTAMP },
      },
      ...fields,
    } as unknown as Brew;
  }
  const settings = { brew_rating: 5 } as Settings;
  const sync = (synced = brew()) => device.syncBrew(synced, settings);

  beforeEach(() => {
    logError = jasmine.createSpy('error');
    spyOn(UILog, 'getInstance').and.returnValue({
      error: logError,
    } as unknown as UILog);
    indexEntries = [{ id: SHOT_ID, timestamp: SHOT_TIMESTAMP }];
    storedNotes = {};
    saved = undefined;
    fetchSpy = spyOn(window, 'fetch').and.callFake(() =>
      Promise.resolve(new Response(indexFile())),
    );
    spyOn(
      window as unknown as { WebSocket: () => FakeSocket },
      'WebSocket',
    ).and.callFake(function () {
      // Called with new, so no arrow function.
      return new FakeSocket();
    });
    // A plain stand-in: the preparation class pulls in the whole app.
    preparation = {
      connectedPreparationDevice: {
        url: 'http://gaggimate.local',
        customParams: { writeBackNotes: true },
      },
    } as unknown as Preparation;
    device = new GaggimateDevice(undefined, preparation);
  });

  it('fills the empty notes of the shot with the brew', async () => {
    expect(await sync()).toBe(
      'PREPARATION_DEVICE.TYPE_GAGGIMATE.WRITE_BACK_NOTES_SUCCESS',
    );
    expect(saved).toEqual(
      jasmine.objectContaining({
        id: String(SHOT_ID),
        rating: 4,
        doseIn: '18',
        grindSetting: '2.5',
        beanType: 'Kenya + Brazil',
        notes: 'sweet',
      }),
    );
  });

  it('keeps what is already noted on the machine', async () => {
    storedNotes = { notes: 'from the machine', rating: 2, doseIn: '17' };

    await sync();

    expect(saved).toEqual(
      jasmine.objectContaining({
        notes: 'from the machine',
        rating: 2,
        doseIn: '17',
        beanType: 'Kenya + Brazil',
      }),
    );
  });

  it('writes nothing and says nothing when nothing is empty on the machine', async () => {
    storedNotes = {
      rating: 3,
      doseIn: '18',
      grindSetting: '3',
      beanType: 'Kenya',
      notes: 'x',
    };

    expect(await sync()).toBeUndefined();
    expect(saved).toBeUndefined();
  });

  it('turns the rating into 1 to 5 stars', async () => {
    const stars = async (rating: number, max: number) => {
      saved = undefined;
      await device.syncBrew(brew({ rating }), {
        brew_rating: max,
      } as Settings);
      return saved?.rating;
    };

    expect(await stars(10, 10)).toBe(5);
    expect(await stars(7, 10)).toBe(4);
    expect(await stars(0.2, 10)).toBe(1);
    expect(await stars(0, 10)).toBe(0);
  });

  it('adds the ratio from dose in and dose out', async () => {
    storedNotes = { doseOut: '36' };

    await sync();

    expect(saved.ratio).toBe('2.00');
  });

  it('writes nothing unless it is turned on for the method', async () => {
    preparation.connectedPreparationDevice.customParams = {
      writeBackNotes: false,
    };

    expect(await sync()).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('writes nothing for a brew without an imported GaggiMate shot', async () => {
    expect(
      await sync(
        brew({
          preparationDeviceBrew: {
            type: PreparationDeviceType.GAGGIMATE,
            params: { shotId: 0, shotTimestamp: SHOT_TIMESTAMP },
          },
        }),
      ),
    ).toBeUndefined();
    expect(
      await sync(
        brew({
          preparationDeviceBrew: {
            type: PreparationDeviceType.XENIA,
            params: { shotId: SHOT_ID, shotTimestamp: SHOT_TIMESTAMP },
          },
        }),
      ),
    ).toBeUndefined();
    expect(saved).toBeUndefined();
  });

  it('writes nothing for a brew imported before the shot start was kept', async () => {
    expect(
      await sync(
        brew({
          preparationDeviceBrew: {
            type: PreparationDeviceType.GAGGIMATE,
            params: { shotId: SHOT_ID, shotTimestamp: 0 },
          },
        }),
      ),
    ).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('writes nothing and tells when the shot id now belongs to another shot', async () => {
    indexEntries = [{ id: SHOT_ID, timestamp: SHOT_TIMESTAMP + 3_600 }];

    expect(await sync()).toBe(
      'PREPARATION_DEVICE.TYPE_GAGGIMATE.WRITE_BACK_NOTES_SHOT_MISMATCH',
    );
    expect(saved).toBeUndefined();
  });

  it('treats a deleted shot as gone', async () => {
    indexEntries = [{ id: SHOT_ID, timestamp: SHOT_TIMESTAMP, deleted: true }];

    expect(await sync()).toBe(
      'PREPARATION_DEVICE.TYPE_GAGGIMATE.WRITE_BACK_NOTES_SHOT_MISMATCH',
    );
  });

  it('tells and logs when the machine cannot be reached', async () => {
    fetchSpy.and.rejectWith(new TypeError('offline'));

    expect(await sync()).toBe(
      'PREPARATION_DEVICE.TYPE_GAGGIMATE.WRITE_BACK_NOTES_ERROR',
    );
    expect(logError).toHaveBeenCalled();
    expect(saved).toBeUndefined();
  });
});
