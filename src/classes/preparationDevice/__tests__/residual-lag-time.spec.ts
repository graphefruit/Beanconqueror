import type { Preparation } from '../../preparation/preparation';
import { Move2Device } from '../move2/move2Device';
import { SanremoYOUDevice } from '../sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../xenia/xeniaDevice';

/**
 * The residual lag time is how long the machine keeps dispensing after brew
 * by weight sent its stop. The graph adds it to the predicted run-on.
 */
describe('Residual lag time of a machine for brew by weight', () => {
  function preparation(customParams?: Record<string, unknown>): Preparation {
    // A plain stand-in: the preparation class pulls in the whole app.
    return {
      connectedPreparationDevice: { url: 'http://machine.local', customParams },
    } as unknown as Preparation;
  }

  afterEach(() => {
    delete (window as unknown as { move2Device?: unknown }).move2Device;
  });

  it('takes the time set for a Xenia, else 1.35 s', () => {
    const lag = (params?: Record<string, unknown>) =>
      new XeniaDevice(
        undefined,
        preparation(params),
      ).getResidualLagTime() as number;

    expect(lag({ residualLagTime: 0.6 })).toBe(0.6);
    expect(lag({})).toBe(1.35);
    expect(lag()).toBe(1.35);
  });

  it('takes the time set for a Sanremo YOU, else 0.9 s', () => {
    const lag = (params?: Record<string, unknown>) =>
      new SanremoYOUDevice(
        undefined,
        preparation(params),
      ).getResidualLagTime() as number;

    expect(lag({ residualLagTime: 1.1 })).toBe(1.1);
    expect(lag({})).toBe(0.9);
    expect(lag()).toBe(0.9);
  });

  it('takes the time set for each Sanremo YOU program P1, P2, P3 and M', () => {
    const device = new SanremoYOUDevice(
      undefined,
      preparation({
        residualLagTime: 2,
        residualLagTimeP1: 0.5,
        residualLagTimeP2: 0.6,
        residualLagTimeP3: 0.7,
        residualLagTimeM: 0.8,
      }),
    );

    expect([1, 2, 3, 4].map((p) => device.getResidualLagTimeByProgram(p)))
      .withContext('P1, P2, P3, M')
      .toEqual([0.5, 0.6, 0.7, 0.8]);
  });

  it('falls back to 0.9 s for a Sanremo YOU program without its own time', () => {
    const device = new SanremoYOUDevice(
      undefined,
      preparation({ residualLagTime: 2, residualLagTimeP1: 0.5 }),
    );

    expect(device.getResidualLagTimeByProgram(2)).toBe(0.9);
    expect(device.getResidualLagTimeByProgram(0)).toBe(0.9);
    expect(
      new SanremoYOUDevice(
        undefined,
        preparation(),
      ).getResidualLagTimeByProgram(1),
    ).toBe(0.9);
  });

  it('keeps a program time of 0 s, the machine stops at once', () => {
    const device = new SanremoYOUDevice(
      undefined,
      preparation({ residualLagTimeP3: 0 }),
    );

    expect(device.getResidualLagTimeByProgram(3)).toBe(0);
  });

  it('takes the time set for a Move 2, else 0.9 s', () => {
    const lag = (params?: Record<string, unknown>) =>
      new Move2Device(undefined, preparation(params)).getResidualLagTime();

    expect(lag({ residualLagTime: 0.4 })).toBe(0.4);
    expect(lag({})).toBe(0.9);
    expect(lag()).toBe(0.9);
  });
});
