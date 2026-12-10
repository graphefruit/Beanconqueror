import { UILog } from '../../../../services/uiLog';
import { sanremoTestProfile } from '../../../../stores/sanremo/__tests__/sanremo-test-profiles';
import { Preparation } from '../../../preparation/preparation';
import { SanremoStopResult, SanremoYOUDevice } from '../sanremoYOUDevice';

describe('SanremoYOUDevice external stop of YOUmod (245) and its heartbeat (246)', () => {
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
  let result: SanremoStopResult | undefined;

  let shown = { groupStatus: 0, statusPhase: 0 };

  function frame(groupStatus: number, statusPhase = 0, keyTea?: number) {
    shown = { groupStatus, statusPhase };
    socket.onmessage({
      data: JSON.stringify({
        status: 1,
        groupStatus,
        statusPhase,
        counterVol: 0,
        doses: keyTea === undefined ? undefined : { keyTea },
      }),
    });
  }
  function detectYoumod() {
    frame(0, 0, 10924);
  }
  function keyTeaValues(): number[] {
    return fetch.calls
      .allArgs()
      .map(([url]) => String(url))
      .filter((url) => url.includes('/api/doses/keyTea/'))
      .map((url) => Number(url.split('/').pop()));
  }
  function logged(): string {
    return JSON.stringify([
      ...log.info.calls.allArgs(),
      ...log.error.calls.allArgs(),
    ]);
  }
  const realSetTimeout = window.setTimeout.bind(window);
  async function flush() {
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => realSetTimeout(resolve, 0));
    }
  }
  /** The machine reports every second; without it the socket counts as taken over after 4 s. */
  async function tick(ms: number) {
    for (let left = ms; left > 0; left -= 1000) {
      jasmine.clock().tick(Math.min(left, 1000));
      frame(shown.groupStatus, shown.statusPhase);
      await flush();
    }
  }

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 6, 8, 0, 0));
    log = jasmine.createSpyObj('UILog', ['info', 'error']);
    spyOn(UILog, 'getInstance').and.returnValue(log);
    fetch = spyOn(window, 'fetch').and.callFake(() =>
      Promise.resolve(Response.json({ result: true })),
    );
    socket = {
      readyState: 1,
      send: jasmine.createSpy('send'),
      close: jasmine.createSpy('close'),
    };
    spyOn(window, 'WebSocket').and.returnValue(socket as unknown as WebSocket);
    const preparation = {
      connectedPreparationDevice: {
        url: 'http://192.168.1.20',
        customParams: {},
      },
    } as unknown as Preparation;
    device = new SanremoYOUDevice(undefined, preparation);
    void device.connectToSocket();
    result = undefined;
  });

  afterEach(() => {
    device.disconnectSocket();
    jasmine.clock().uninstall();
  });

  describe('the stop', () => {
    function stop() {
      void device.stopActualShot().then((_result) => (result = _result));
    }

    it('sends cmd 3 once when the shot still runs 3 s after 245, for a YOUmod without 245', async () => {
      detectYoumod();
      frame(1, 1);
      stop();
      await flush();
      expect(keyTeaValues()).toEqual([245]);

      for (let t = 0; t < 3000; t += 300) {
        jasmine.clock().tick(300);
        frame(1, 1);
      }
      await flush();
      expect(keyTeaValues()).toEqual([245, 244, 3, 1]);
      expect(logged()).toContain('cmd 3');
      expect(logged()).not.toContain('192.168');

      for (let t = 0; t < 3000; t += 300) {
        jasmine.clock().tick(300);
        frame(1, 1);
      }
      await flush();
      expect(result).toBe('failed');
      expect(keyTeaValues()).toEqual([245, 244, 3, 1]);
    });

    /** 245 gets through, the shot runs on for 3 s, cmd 3 then stops it. */
    async function stopIgnoringWeightStop() {
      detectYoumod();
      frame(1, 1);
      stop();
      await flush();
      for (let t = 0; t < 3000; t += 300) {
        jasmine.clock().tick(300);
        frame(1, 1);
      }
      await flush();
      frame(0, 0);
      await tick(2000);
      expect(result).toBe('confirmed');
    }

    it('stops every later shot at once with cmd 3 once the firmware ignored 245', async () => {
      await stopIgnoringWeightStop();
      expect(logged()).toContain('the firmware ignored 245');
      expect(logged()).not.toContain('192.168');
      // A reconnect does not change the firmware.
      device.disconnectSocket();
      void device.connectToSocket();
      socket.onopen({});
      detectYoumod();
      fetch.calls.reset();

      frame(1, 1);
      stop();
      await flush();
      expect(keyTeaValues()).toEqual([244, 3, 1]);
    });

    it('keeps 245 when it could not be sent, the firmware may well know it', async () => {
      detectYoumod();
      frame(1, 1);
      let calls = 0;
      fetch.and.callFake(() =>
        calls++ < 2
          ? Promise.reject(new Error('timeout'))
          : Promise.resolve(Response.json({ result: true })),
      );
      stop();
      await flush();
      for (let t = 0; t < 3000; t += 300) {
        jasmine.clock().tick(300);
        frame(1, 1);
      }
      await flush();
      expect(logged()).toContain('as 245 was not sent');
      expect(logged()).not.toContain('ignored 245');
      frame(0, 0);
      await tick(2000);
      fetch.calls.reset();

      frame(1, 1);
      stop();
      await flush();
      expect(keyTeaValues()).toEqual([245]);
    });

    it('sends 245 a second time when the first one gets no answer', async () => {
      detectYoumod();
      frame(1, 1);
      let calls = 0;
      fetch.and.callFake(() =>
        calls++ === 0
          ? Promise.reject(new Error('timeout'))
          : Promise.resolve(Response.json({ result: true })),
      );
      stop();
      await flush();
      expect(keyTeaValues()).toEqual([245, 245]);

      jasmine.clock().tick(300);
      frame(0, 0);
      await tick(2000);
      expect(result).toBe('confirmed');
    });

    it('falls back to cmd 3 when 245 cannot be sent while the shot runs on', async () => {
      detectYoumod();
      frame(1, 1);
      let calls = 0;
      fetch.and.callFake(() =>
        calls++ < 2
          ? Promise.reject(new Error('timeout'))
          : Promise.resolve(Response.json({ result: true })),
      );
      stop();
      await flush();
      expect(result).toBeUndefined();

      for (let t = 0; t < 3000; t += 300) {
        jasmine.clock().tick(300);
        frame(1, 1);
      }
      await flush();
      expect(keyTeaValues()).toEqual([245, 245, 244, 3, 1]);
    });
  });

  describe('the heartbeat', () => {
    let armed: boolean;
    let release: () => void;

    beforeEach(() => {
      armed = true;
    });

    function hold() {
      release = device.holdWeightStop(() => armed);
    }

    it('tells YOUmod at once and then every 8 s that the app holds the target', async () => {
      detectYoumod();
      hold();
      await flush();
      expect(keyTeaValues()).toEqual([246]);

      await tick(7000);
      expect(keyTeaValues()).toEqual([246]);
      await tick(1000);
      expect(keyTeaValues()).toEqual([246, 246]);
      await tick(8000);
      expect(keyTeaValues()).toEqual([246, 246, 246]);
    });

    it('goes on during the shot', async () => {
      detectYoumod();
      hold();
      await flush();
      frame(1, 1);
      await tick(8000);
      expect(keyTeaValues()).toEqual([246, 246]);
    });

    it('writes nothing to keyTea on the standard firmware, where it is the tea dose', async () => {
      frame(0);
      hold();
      await tick(20000);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('starts as soon as YOUmod reports itself', async () => {
      frame(0);
      hold();
      await tick(3000);
      detectYoumod();
      await tick(1000);
      expect(keyTeaValues()).toEqual([246]);
    });

    it('keeps its 8 s over a reconnect instead of sending again at once', async () => {
      detectYoumod();
      hold();
      await flush();
      await tick(2000);
      socket.onopen({});
      await tick(1000);
      detectYoumod();
      await tick(4000);
      expect(keyTeaValues()).toEqual([246]);
      await tick(1000);
      expect(keyTeaValues()).toEqual([246, 246]);
    });

    it('starts at once when the brew begins to hold the target, and stops when it lets go', async () => {
      armed = false;
      detectYoumod();
      hold();
      await tick(10000);
      expect(keyTeaValues()).toEqual([]);

      armed = true;
      await tick(1000);
      expect(keyTeaValues()).toEqual([246]);

      armed = false;
      await tick(20000);
      expect(keyTeaValues()).toEqual([246]);
    });

    it('pauses during a profile upload and goes on afterwards', async () => {
      detectYoumod();
      hold();
      await flush();
      let answer: () => void;
      fetch.and.callFake(
        () =>
          new Promise<Response>(
            (resolve) =>
              (answer = () => resolve(Response.json({ result: true }))),
          ),
      );
      const cancel = new AbortController();
      const upload = device
        .uploadYoumodProfile(sanremoTestProfile(), 12, {
          signal: cancel.signal,
        })
        .catch(() => undefined);
      await tick(16000);
      expect(keyTeaValues()).toEqual([246, 241]);

      fetch.and.callFake(() =>
        Promise.resolve(Response.json({ result: true })),
      );
      cancel.abort();
      answer();
      await upload;
      await tick(1000);
      expect(keyTeaValues()).toEqual([246, 241, 246]);
    });

    it('only logs a failed heartbeat and tries again 8 s later', async () => {
      detectYoumod();
      fetch.and.rejectWith(new Error('unreachable'));
      hold();
      await flush();
      expect(logged()).toContain('Heartbeat (246) could not be sent');
      expect(logged()).not.toContain('192.168');

      fetch.and.callFake(() =>
        Promise.resolve(Response.json({ result: true })),
      );
      await tick(8000);
      expect(keyTeaValues()).toEqual([246, 246]);
    });

    it('ends for a firmware that ignored 245, as it knows no 246 either', async () => {
      detectYoumod();
      frame(1, 1);
      void device.stopActualShot().then((_result) => (result = _result));
      await flush();
      for (let t = 0; t < 3000; t += 300) {
        jasmine.clock().tick(300);
        frame(1, 1);
      }
      frame(0, 0);
      await tick(2000);
      fetch.calls.reset();

      hold();
      await tick(20000);
      expect(keyTeaValues()).toEqual([]);
    });

    it('keeps the detection of the runtime when the socket opens, as the tags pause during the shot', async () => {
      fetch.and.callFake((url: RequestInfo | URL) =>
        Promise.resolve(
          Response.json(
            (url instanceof Request ? url.url : url.toString()).endsWith(
              '/api/runtime',
            )
              ? { status: 1, doses: { keyTea: 10924 } }
              : { result: true },
          ),
        ),
      );
      await device.deviceConnected();
      hold();
      await flush();
      socket.onopen({});
      frame(1, 1);
      await tick(8000);
      expect(keyTeaValues()).toEqual([246, 246]);
    });

    it('sends a stop right after a heartbeat still on its way, never beside it', async () => {
      detectYoumod();
      let answer: () => void;
      fetch.and.callFake(
        () =>
          new Promise<Response>(
            (resolve) =>
              (answer = () => resolve(Response.json({ result: true }))),
          ),
      );
      hold();
      await flush();
      frame(1, 1);
      void device.stopActualShot().then((_result) => (result = _result));
      const waiting = device
        .sendYoumodCommand({ kind: 'stop' })
        .catch(() => undefined);
      await flush();
      expect(keyTeaValues()).toEqual([246]);

      fetch.and.callFake(() =>
        Promise.resolve(Response.json({ result: true })),
      );
      answer();
      await waiting;
      await flush();
      expect(keyTeaValues()).toEqual([246, 245, 244, 3, 1]);
    });

    it('does not hold up a stop', async () => {
      detectYoumod();
      hold();
      await flush();
      frame(1, 1);
      void device.stopActualShot().then((_result) => (result = _result));
      await flush();
      expect(keyTeaValues()).toEqual([246, 245]);
    });

    it('ends when the brew lets go of the machine', async () => {
      detectYoumod();
      hold();
      await flush();
      release();
      await tick(30000);
      expect(keyTeaValues()).toEqual([246]);
    });

    it('ends with the connection and leaves no timer behind', async () => {
      detectYoumod();
      hold();
      await flush();
      device.disconnectSocket();
      // A timer left behind would beat without a hold and throw in the tick.
      detectYoumod();
      await tick(30000);
      expect(keyTeaValues()).toEqual([246]);
    });

    it('keeps one timer when the brew holds the target again', async () => {
      detectYoumod();
      hold();
      await flush();
      const first = release;
      hold();
      await flush();
      first();
      await tick(8000);
      expect(keyTeaValues()).toEqual([246, 246]);
    });
  });

  it('tells the machine nothing over key 221, which starves its Modbus queue', async () => {
    socket.onopen({});
    detectYoumod();
    await tick(5000);
    expect(
      socket.send.calls
        .allArgs()
        .some(
          ([data]) =>
            (JSON.parse(String(data)) as { key?: number }).key === 221,
        ),
    ).toBeFalse();
  });
});
