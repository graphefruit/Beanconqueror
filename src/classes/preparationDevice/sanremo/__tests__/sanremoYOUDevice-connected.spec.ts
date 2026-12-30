import { UILog } from '../../../../services/uiLog';
import { spyOnHttpRequests } from '../../../../test-utils/http-requests';
import { Preparation } from '../../../preparation/preparation';
import { SanremoYOUDevice } from '../sanremoYOUDevice';

describe('SanremoYOUDevice connection check', () => {
  let device: SanremoYOUDevice;
  let fetch: jasmine.Spy;

  // CapacitorHttp is a plugin proxy that a spy cannot replace; on the web it goes through fetch.
  function answer(status: number, machineStatus = 0) {
    fetch.and.callFake(() =>
      Promise.resolve(Response.json({ status: machineStatus }, { status })),
    );
  }

  beforeEach(() => {
    spyOn(UILog, 'getInstance').and.returnValue(
      jasmine.createSpyObj('UILog', ['info', 'error']),
    );
    fetch = spyOn(window, 'fetch');
    const preparation = {
      connectedPreparationDevice: { url: 'http://192.168.1.20' },
    } as unknown as Preparation;
    device = new SanremoYOUDevice(undefined, preparation);
  });

  it('counts a 200 answer of the runtime as connected', async () => {
    answer(200);
    await expectAsync(device.deviceConnected()).toBeResolvedTo(true);
    expect(String(fetch.calls.mostRecent().args[0])).toContain(
      'http://192.168.1.20/api/runtime',
    );
  });

  it('waits five seconds for the machine, so that one that is off does not hold the form up', async () => {
    const request = await spyOnHttpRequests();
    answer(200);
    await device.deviceConnected();
    await device.isMachineTurnedOn();
    expect(
      request.calls.allArgs().map(([{ connectTimeout }]) => connectTimeout),
    ).toEqual([5000, 5000]);
  });

  it('tells a reachable machine that is switched off from one that is on', async () => {
    expect(device.isTurnedOff()).toBeFalse();

    answer(200, 0);
    await device.deviceConnected();
    expect(device.isTurnedOff()).toBeTrue();

    answer(200, 1);
    await device.deviceConnected();
    expect(device.isTurnedOff()).toBeFalse();
  });

  it('rejects an HTTP error answer like an unreachable machine', async () => {
    answer(503);
    await expectAsync(device.deviceConnected()).toBeRejectedWithError(
      'Unexpected HTTP status 503',
    );
  });

  it('rejects when the machine cannot be reached', async () => {
    fetch.and.rejectWith(new Error('connection refused'));
    await expectAsync(device.deviceConnected()).toBeRejectedWithError(
      'connection refused',
    );
  });

  it('detects the custom firmware from the keyTea tag of the runtime', async () => {
    fetch.and.callFake(() =>
      Promise.resolve(
        Response.json({ status: 1, doses: { keyTea: 10924 } }, { status: 200 }),
      ),
    );
    expect(device.isYoumodDetected()).toBeFalse();
    await device.deviceConnected();
    expect(device.isYoumodDetected()).toBeTrue();
  });

  it('keeps the standard firmware for a tea dose in the runtime', async () => {
    fetch.and.callFake(() =>
      Promise.resolve(
        Response.json({ status: 1, doses: { keyTea: 40 } }, { status: 200 }),
      ),
    );
    await device.deviceConnected();
    expect(device.isYoumodDetected()).toBeFalse();
  });
});
