import { UILog } from '../../../../services/uiLog';
import { sanremoTestProfile } from '../../../../stores/sanremo/__tests__/sanremo-test-profiles';
import { Preparation } from '../../../preparation/preparation';
import { SanremoApiError } from '../sanremo-api';
import { SanremoYOUDevice } from '../sanremoYOUDevice';

describe('SanremoYOUDevice Local API and YOUmod', () => {
  let device: SanremoYOUDevice;
  let fetch: jasmine.Spy;
  let log: jasmine.SpyObj<UILog>;
  let socket: {
    readyState: number;
    send: jasmine.Spy;
    close: jasmine.Spy;
    onmessage?: (event: { data: string }) => void;
    onopen?: (event: object) => void;
  };

  // CapacitorHttp is a plugin proxy that a spy cannot replace; on the web it goes through fetch.
  function answer(body: object, status = 200) {
    fetch.and.callFake(() => Promise.resolve(Response.json(body, { status })));
  }
  function urls(): string[] {
    return fetch.calls.allArgs().map(([url]) => String(url));
  }
  function frame(groupStatus: number, keyTea?: number) {
    socket.onmessage({
      data: JSON.stringify({
        status: 1,
        groupStatus,
        doses: keyTea === undefined ? undefined : { keyTea },
      }),
    });
  }
  async function failure(run: Promise<unknown>): Promise<string> {
    try {
      await run;
    } catch (error) {
      return error instanceof SanremoApiError ? error.code : String(error);
    }
    return 'NONE';
  }

  beforeEach(() => {
    log = jasmine.createSpyObj('UILog', ['info', 'error']);
    spyOn(UILog, 'getInstance').and.returnValue(log);
    fetch = spyOn(window, 'fetch');
    answer({ result: true });
    socket = {
      readyState: 1,
      send: jasmine.createSpy('send'),
      close: jasmine.createSpy('close'),
    };
    spyOn(window, 'WebSocket').and.returnValue(socket as unknown as WebSocket);
    const preparation = {
      connectedPreparationDevice: { url: 'http://192.168.1.20' },
    } as unknown as Preparation;
    device = new SanremoYOUDevice(undefined, preparation);
  });

  afterEach(() => {
    device.disconnectSocket();
  });

  it('reads only the firmware versions and logs nothing of the answer', async () => {
    answer({
      mac: '5CCF7F8DAA59',
      apWpaPwd: 'secret-pass',
      staSsid: 'HomeNet',
      serialNumber: 'SN-1',
      fwVerWifi: '0.08.000',
      fwType: '00FE',
      fwBoard: '1.41',
      fwDisplay: '1.39',
    });

    const info = await device.getIdInfo();

    expect(info).toEqual({
      fwVerWifi: '0.08.000',
      fwType: '00FE',
      fwBoard: '1.41',
      fwDisplay: '1.39',
    });
    expect(urls()).toEqual(['http://192.168.1.20/api/id']);
    const logged = JSON.stringify([
      ...log.info.calls.allArgs(),
      ...log.error.calls.allArgs(),
    ]);
    for (const secret of ['5CCF7F8DAA59', 'secret-pass', 'HomeNet', 'SN-1']) {
      expect(logged).not.toContain(secret);
    }
  });

  it('reads and sets temperatures, steam pressure and scheduler', async () => {
    answer({ tempGroup: 92.4 });
    expect(await device.getApiTemperature('group')).toBe(92.4);
    answer({ steamPressure: 1.4 });
    expect(await device.getSteamPressure()).toBe(1.4);
    answer({ enabled: 0 });
    expect((await device.getScheduler()).enabled).toBeFalse();

    answer({ result: true });
    fetch.calls.reset();
    await device.setApiTemperature('coffeeBoiler', 93.5);
    await device.setSteamPressure(1.5);
    await device.setSchedulerEnabled(true);
    await device.setSchedulerSlot(2, {
      onHour: 7,
      onMinute: 0,
      offHour: 9,
      offMinute: 30,
      days: 31,
      after: 'off',
    });
    await device.paddle('start');

    expect(urls()).toEqual([
      'http://192.168.1.20/api/temperature/coffeeBoiler/935',
      'http://192.168.1.20/api/pressure/steamPressure/15',
      'http://192.168.1.20/api/scheduler/on',
      'http://192.168.1.20/api/scheduler/slot2/7/0/9/30/31/0',
      'http://192.168.1.20/api/action/pad/start',
    ]);
  });

  it('reports a refused value and an unreachable machine instead of swallowing them', async () => {
    answer({ result: false });
    expect(await failure(device.setApiTemperature('group', 93))).toBe(
      'REJECTED',
    );
    fetch.and.rejectWith(new Error('no route'));
    expect(await failure(device.setSteamPressure(1.2))).toBe('UNREACHABLE');
    expect(log.error.calls.count()).toBeGreaterThan(0);
  });

  it('does not send a value outside the range', async () => {
    expect(await failure(device.setApiTemperature('group', 120))).toBe(
      'OUT_OF_RANGE',
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('writes no time window during a shot, also on the standard firmware', async () => {
    void device.connectToSocket();
    socket.onopen({});
    const window = {
      onHour: 7,
      onMinute: 0,
      offHour: 9,
      offMinute: 30,
      days: 31,
      after: 'eco' as const,
    };
    frame(1);

    expect(await failure(device.setSchedulerSlot(1, window))).toBe('BREWING');
    expect(fetch).not.toHaveBeenCalled();

    frame(0);
    await device.setSchedulerSlot(1, window);
    expect(urls()).toEqual([
      'http://192.168.1.20/api/scheduler/slot1/7/0/9/30/31/1',
    ]);
  });

  it('writes no time window while a status does not name the program', async () => {
    void device.connectToSocket();
    socket.onopen({});
    const window = {
      onHour: 7,
      onMinute: 0,
      offHour: 9,
      offMinute: 30,
      days: 31,
      after: 'eco' as const,
    };
    socket.onmessage({ data: JSON.stringify({ status: 1 }) });

    expect(await failure(device.setSchedulerSlot(1, window))).toBe('BREWING');
    expect(fetch).not.toHaveBeenCalled();
  });

  describe('YOUmod', () => {
    beforeEach(() => {
      void device.connectToSocket();
      socket.onopen({});
    });

    it('writes nothing to keyTea before the custom firmware has reported itself', async () => {
      frame(0, 195);

      expect(device.isYoumodDetected()).toBeFalse();
      expect(
        await failure(device.sendYoumodCommand({ kind: 'backflush' })),
      ).toBe('NOT_CUSTOM');
      expect(
        await failure(device.uploadYoumodProfile(sanremoTestProfile(), 12)),
      ).toBe('NOT_CUSTOM');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('sends a command once the custom firmware has reported itself', async () => {
      frame(0, 10935);

      await device.sendYoumodCommand({ kind: 'deckLights', percent: 25 });

      expect(device.isYoumodDetected()).toBeTrue();
      expect(urls()).toEqual([
        'http://192.168.1.20/api/doses/keyTea/244',
        'http://192.168.1.20/api/doses/keyTea/7',
        'http://192.168.1.20/api/doses/keyTea/25',
      ]);
    });

    it('sends only the stop during a shot, also during rinsing', async () => {
      frame(0, 10935);
      frame(5, 0);

      expect(
        await failure(device.sendYoumodCommand({ kind: 'eco', mode: 'ready' })),
      ).toBe('BREWING');
      await device.sendYoumodCommand({ kind: 'stop' });
      expect(urls().length).toBe(3);
    });

    it('detects again after a new connection', () => {
      frame(0, 10935);
      expect(device.isYoumodDetected()).toBeTrue();

      device.disconnectSocket();
      void device.connectToSocket();
      socket.onopen({});

      expect(device.isYoumodDetected()).toBeFalse();
    });

    it('is known to have shown also once that connection has ended', () => {
      frame(0, 195);
      expect(device.hasShownYoumod()).toBeFalse();
      frame(0, 10935);
      device.disconnectSocket();

      expect(device.hasShownYoumod()).toBeTrue();
    });

    it('writes nothing once the connection is lost, the shot state is unknown then', async () => {
      frame(0, 10935);

      device.disconnectSocket();

      expect(device.isYoumodDetected()).toBeFalse();
      expect(
        await failure(device.sendYoumodCommand({ kind: 'backflush' })),
      ).toBe('NOT_CUSTOM');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('uploads only a profile the rules allow and counts a refused write as failure', async () => {
      frame(0, 10935);

      expect(
        await failure(
          device.uploadYoumodProfile(
            { ...sanremoTestProfile(), pmax: 100 },
            12,
          ),
        ),
      ).toBe('INVALID_PROFILE');
      expect(fetch).not.toHaveBeenCalled();

      const progress: number[] = [];
      await device.uploadYoumodProfile(sanremoTestProfile(), 12, {
        onProgress: (sent) => progress.push(sent),
      });
      expect(urls()[0]).toBe('http://192.168.1.20/api/doses/keyTea/241');
      expect(urls()[urls().length - 1]).toBe(
        'http://192.168.1.20/api/doses/keyTea/12',
      );
      expect(progress[progress.length - 1]).toBe(urls().length);

      answer({ result: false });
      expect(
        await failure(device.sendYoumodCommand({ kind: 'backflush' })),
      ).toBe('REJECTED');
    });

    it('accepts a write answer without a result field', async () => {
      frame(0, 10935);
      answer({});

      await expectAsync(
        device.sendYoumodCommand({ kind: 'backflush' }),
      ).toBeResolved();
    });
  });
});
