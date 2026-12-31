import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { UILog } from '../../../../services/uiLog';
import { sanremoTestProfile } from '../../../../stores/sanremo/__tests__/sanremo-test-profiles';
import { drainMicrotasks } from '../../../../test-utils/fake-clock';
import { Preparation } from '../../../preparation/preparation';
import { SanremoStopResult, SanremoYOUDevice } from '../sanremoYOUDevice';

describe('SanremoYOUDevice with YOUmod: Wi-Fi stop, heartbeat (246) and final weight', () => {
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
  /** Group temperature, then the Power revision when given (the tags rotate while idle). */
  function detectYoumod(rev?: number) {
    frame(0, 0, 10924);
    if (rev !== undefined) {
      frame(0, 0, 32000 + rev);
    }
  }
  function keyTeaValues(): number[] {
    return fetch.calls
      .allArgs()
      .map(([url]) => String(url))
      .filter((url) => url.includes('/api/doses/keyTea/'))
      .map((url) => Number(url.split('/').pop()));
  }
  function socketSent(): Record<string, unknown>[] {
    return socket.send.calls
      .allArgs()
      .map(([data]) => JSON.parse(String(data)) as Record<string, unknown>);
  }
  function stopFrames(): Record<string, unknown>[] {
    return socketSent().filter((sent) => sent.key === 220);
  }
  function logged(): string {
    return JSON.stringify([
      ...log.info.calls.allArgs(),
      ...log.error.calls.allArgs(),
    ]);
  }
  /** An answer of the machine is read in a few turns. */
  async function flush() {
    for (let i = 0; i < 5; i++) {
      await drainMicrotasks();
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
  /** Writes hang from now on; the returned function answers the last one and lets the next ones through. */
  function hanging(): () => void {
    let answer: () => void;
    fetch.and.callFake(
      () =>
        new Promise<Response>(
          (resolve) =>
            (answer = () => resolve(Response.json({ result: true }))),
        ),
    );
    return () => {
      fetch.and.callFake(() =>
        Promise.resolve(Response.json({ result: true })),
      );
      answer();
    };
  }
  function stop() {
    void device.stopActualShot().then((_result) => (result = _result));
  }

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 10, 8, 0, 0));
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
    it('stops a YOUmod from rev 156 over the socket with value 0, without waiting for a keyTea write on its way', async () => {
      detectYoumod(156);
      const answer = hanging();
      const waiting = device
        .sendYoumodCommand({ kind: 'deckLights', percent: 50 })
        .catch(() => undefined);
      await flush();
      frame(1, 1);
      stop();
      await flush();

      expect(stopFrames()).toEqual([{ key: 220, id: 1, value: 0 }]);
      expect(keyTeaValues()).toEqual([244]);
      answer();
      await waiting;
    });

    it('names the running program, P1 for a shot that reports none', async () => {
      detectYoumod(156);
      frame(3, 1);
      stop();
      await flush();
      expect(stopFrames()).toEqual([{ key: 220, id: 3, value: 0 }]);
      jasmine.clock().tick(300);
      frame(0, 0);
      await tick(2000);
      expect(result).toBe('confirmed');

      socket.send.calls.reset();
      frame(0, 2);
      stop();
      await flush();
      expect(stopFrames()).toEqual([{ key: 220, id: 1, value: 0 }]);
    });

    it('confirms the stop when the machine ends the shot', async () => {
      detectYoumod(156);
      frame(1, 1);
      stop();
      socket.onmessage({ data: JSON.stringify({ key: 220, success: true }) });
      jasmine.clock().tick(300);
      frame(0, 0);
      await tick(2000);
      expect(result).toBe('confirmed');
      expect(keyTeaValues()).toEqual([]);
      expect(logged()).toContain('Stop acknowledged');
    });

    it('sends 245 once when the shot still runs 1 s after the Wi-Fi stop, then nothing more', async () => {
      detectYoumod(156);
      frame(1, 1);
      stop();
      await flush();
      for (let t = 0; t < 900; t += 300) {
        jasmine.clock().tick(300);
        frame(1, 1);
      }
      await flush();
      expect(keyTeaValues()).toEqual([]);
      for (let t = 900; t < 1200; t += 300) {
        jasmine.clock().tick(300);
        frame(1, 1);
      }
      await flush();
      expect(keyTeaValues()).toEqual([245]);
      expect(stopFrames().length).toBe(1);

      for (let t = 0; t < 3000; t += 300) {
        jasmine.clock().tick(300);
        frame(1, 1);
      }
      await flush();
      expect(result).toBe('failed');
      expect(keyTeaValues()).toEqual([245]);
      expect(logged()).not.toContain('192.168');
    });

    for (const rev of [undefined, 150]) {
      it(`stops a YOUmod with cmd 3 when its revision is ${rev ?? 'not reported'}`, async () => {
        detectYoumod(rev);
        frame(1, 1);
        stop();
        await flush();
        expect(keyTeaValues()).toEqual([244, 3, 1]);
        expect(stopFrames()).toEqual([]);
      });
    }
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
      detectYoumod(156);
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

    it('pauses during the shot, which keeps what the machine learned at its start', async () => {
      detectYoumod(156);
      hold();
      await flush();
      frame(1, 1);
      await tick(20000);
      expect(keyTeaValues()).toEqual([246]);

      frame(0, 0);
      await tick(1000);
      expect(keyTeaValues()).toEqual([246, 246]);
    });

    it('writes nothing to keyTea on the standard firmware, where it is the tea dose', async () => {
      frame(0);
      hold();
      await tick(20000);
      expect(fetch).not.toHaveBeenCalled();
    });

    for (const rev of [undefined, 155]) {
      it(`writes nothing for a YOUmod with revision ${rev ?? 'not reported'}`, async () => {
        detectYoumod(rev);
        hold();
        await tick(20000);
        expect(keyTeaValues()).toEqual([]);
      });
    }

    it('starts as soon as YOUmod reports rev 156', async () => {
      detectYoumod();
      hold();
      await tick(3000);
      frame(0, 0, 32156);
      await tick(1000);
      expect(keyTeaValues()).toEqual([246]);
    });

    it('keeps its 8 s over a reconnect instead of sending again at once', async () => {
      detectYoumod(156);
      hold();
      await flush();
      await tick(2000);
      socket.onopen({});
      await tick(1000);
      detectYoumod(156);
      await tick(4000);
      expect(keyTeaValues()).toEqual([246]);
      await tick(1000);
      expect(keyTeaValues()).toEqual([246, 246]);
    });

    it('only logs a failed heartbeat and tries again 2 s later', async () => {
      detectYoumod(156);
      fetch.and.rejectWith(new Error('unreachable'));
      hold();
      await flush();
      expect(logged()).toContain('Heartbeat (246) could not be sent');
      expect(logged()).not.toContain('192.168');

      fetch.and.callFake(() =>
        Promise.resolve(Response.json({ result: true })),
      );
      await tick(1000);
      expect(keyTeaValues()).toEqual([246]);
      await tick(1000);
      expect(keyTeaValues()).toEqual([246, 246]);
      await tick(7000);
      expect(keyTeaValues()).toEqual([246, 246]);
    });

    it('disarms once with 0 when the brew lets go while idle', async () => {
      detectYoumod(156);
      hold();
      await flush();
      release();
      await flush();
      expect(keyTeaValues()).toEqual([246, 0]);
      await tick(30000);
      expect(keyTeaValues()).toEqual([246, 0]);
    });

    it('disarms once when the target goes while idle and arms again when it comes back', async () => {
      detectYoumod(156);
      hold();
      await flush();
      armed = false;
      await tick(5000);
      expect(keyTeaValues()).toEqual([246, 0]);
      armed = true;
      await tick(1000);
      expect(keyTeaValues()).toEqual([246, 0, 246]);
    });

    it('sends no 0 during a shot and none without a 246 before', async () => {
      detectYoumod(156);
      armed = false;
      hold();
      await tick(3000);
      release();
      await flush();
      expect(keyTeaValues()).toEqual([]);

      armed = true;
      hold();
      await flush();
      frame(1, 1);
      release();
      await tick(10000);
      expect(keyTeaValues()).toEqual([246]);
    });

    it('disarms after the shot when the brew let go during it, so a shot started by hand gets no raised limit', async () => {
      detectYoumod(156);
      hold();
      await flush();
      await tick(6000);
      frame(1, 1);
      await tick(4000);
      release();
      await tick(3000);
      expect(keyTeaValues()).toEqual([246]);
      frame(0, 0);
      await tick(1000);
      expect(keyTeaValues()).toEqual([246, 0]);
      await tick(30000);
      expect(keyTeaValues()).toEqual([246, 0]);
    });

    it('sends no 0 after the shot once the 246 is older than the 20 s the machine looks back', async () => {
      detectYoumod(156);
      hold();
      await flush();
      frame(1, 1);
      release();
      await tick(21000);
      frame(0, 0);
      await tick(5000);
      expect(keyTeaValues()).toEqual([246]);
    });

    it('tries a lost 0 again until the machine took it', async () => {
      detectYoumod(156);
      hold();
      await flush();
      fetch.and.rejectWith(new Error('unreachable'));
      release();
      await flush();
      expect(logged()).toContain('Disarm (0) could not be sent');
      fetch.and.callFake(() =>
        Promise.resolve(Response.json({ result: true })),
      );
      await tick(1000);
      expect(keyTeaValues()).toEqual([246, 0, 0]);
      await tick(30000);
      expect(keyTeaValues()).toEqual([246, 0, 0]);
    });

    it('starts a program only after the 246 on its way, so the machine arms for that shot', async () => {
      detectYoumod(156);
      const answer = hanging();
      hold();
      const started = device.startShot(SanremoYOUMode.MANUAL_CONTROLLING);
      await flush();
      expect(fetch.calls.count()).toBe(1);
      expect(keyTeaValues()).toEqual([246]);
      answer();
      await started;
      expect(String(fetch.calls.mostRecent().args[0])).not.toContain('keyTea');
    });

    it('starts at the latest 2 s after a 246 that hangs', async () => {
      detectYoumod(156);
      hanging();
      hold();
      const started = device.startShot(SanremoYOUMode.MANUAL_CONTROLLING);
      await flush();
      expect(fetch.calls.count()).toBe(1);
      jasmine.clock().tick(2000);
      await flush();
      expect(fetch.calls.count()).toBe(2);
      void started.catch(() => undefined);
    });

    it('pauses during a profile upload and goes on afterwards', async () => {
      detectYoumod(156);
      hold();
      await flush();
      const answer = hanging();
      const cancel = new AbortController();
      const upload = device
        .uploadYoumodProfile(sanremoTestProfile(), 12, {
          signal: cancel.signal,
        })
        .catch(() => undefined);
      await tick(16000);
      expect(keyTeaValues()).toEqual([246, 241]);

      cancel.abort();
      answer();
      await upload;
      await tick(1000);
      expect(keyTeaValues()).toEqual([246, 241, 246]);
    });

    it('does not hold up the Wi-Fi stop while a heartbeat is on its way', async () => {
      detectYoumod(156);
      const answer = hanging();
      hold();
      await flush();
      frame(1, 1);
      stop();
      await flush();
      expect(keyTeaValues()).toEqual([246]);
      expect(stopFrames().length).toBe(1);
      answer();
    });

    it('ends with the connection and leaves no timer behind', async () => {
      detectYoumod(156);
      hold();
      await flush();
      device.disconnectSocket();
      // A timer left behind would beat without a hold and throw in the tick.
      detectYoumod(156);
      await tick(30000);
      expect(keyTeaValues()).toEqual([246]);
    });

    it('keeps one timer when the brew holds the target again', async () => {
      detectYoumod(156);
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

  describe('the final weight', () => {
    it('sends the cup weight once the shot BeanConqueror ended shows its end, on rev 158', async () => {
      detectYoumod(158);
      frame(1, 1);
      stop();
      device.sendYoumodFinalWeight(36);
      await tick(900);
      expect(keyTeaValues()).toEqual([]);

      frame(0, 0);
      await tick(6000);
      expect(keyTeaValues()).toEqual([244, 13, 4, 244, 14, 61]);
      await tick(30000);
      expect(keyTeaValues()).toEqual([244, 13, 4, 244, 14, 61]);
    });

    it('sends at once when the machine already stands, once per shot', async () => {
      detectYoumod(158);
      frame(1, 1);
      stop();
      frame(0, 0);
      device.sendYoumodFinalWeight(42.04);
      device.sendYoumodFinalWeight(43);
      await tick(6000);
      expect(keyTeaValues()).toEqual([244, 13, 5, 244, 14, 21]);
    });

    it('sends nothing to rev 156 and says why in the log', async () => {
      detectYoumod(156);
      frame(1, 1);
      stop();
      frame(0, 0);
      device.sendYoumodFinalWeight(36);
      await tick(5000);
      expect(keyTeaValues()).toEqual([]);
      expect(logged()).toContain('Final weight not sent');
    });

    it('sends nothing on the standard firmware', async () => {
      frame(1, 1);
      stop();
      fetch.calls.reset();
      frame(0, 0);
      device.sendYoumodFinalWeight(36);
      await tick(5000);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('logs a weight out of range instead of sending it', async () => {
      detectYoumod(158);
      frame(1, 1);
      stop();
      frame(0, 0);
      device.sendYoumodFinalWeight(3);
      await tick(5000);
      expect(keyTeaValues()).toEqual([]);
      expect(logged()).toContain('Final weight not sent');
    });

    it('waits for the revision, but drops the weight once a new shot runs', async () => {
      detectYoumod();
      frame(1, 1);
      stop();
      await flush();
      fetch.calls.reset();
      device.sendYoumodFinalWeight(36);
      frame(0, 0);
      await tick(2000);
      frame(2, 1);
      frame(0, 0, 32158);
      await tick(5000);
      expect(keyTeaValues()).toEqual([]);
      expect(logged()).toContain('Final weight not sent');
    });

    it('drops the weight more than 25 s after the shot ended', async () => {
      detectYoumod();
      frame(1, 1);
      stop();
      await flush();
      fetch.calls.reset();
      device.sendYoumodFinalWeight(36);
      frame(0, 0);
      await tick(26000);
      frame(0, 0, 32158);
      await tick(5000);
      expect(keyTeaValues()).toEqual([]);
      expect(logged()).toContain('Final weight not sent');
    });

    it('only logs a value the machine did not take', async () => {
      detectYoumod(158);
      frame(1, 1);
      stop();
      frame(0, 0);
      fetch.and.rejectWith(new Error('unreachable'));
      device.sendYoumodFinalWeight(36);
      await tick(3000);
      expect(keyTeaValues()).toEqual([244]);
      expect(logged()).toContain('Final weight could not be sent');
      expect(logged()).not.toContain('192.168');
    });

    it('sends nothing for a shot the machine had already ended when the app tried to stop it', async () => {
      detectYoumod(158);
      frame(1, 1);
      frame(0, 0);
      stop();
      await flush();
      expect(result).toBe('not_running');
      device.sendYoumodFinalWeight(36);
      await tick(6000);
      expect(keyTeaValues()).toEqual([]);
    });

    it('is dropped with the connection', async () => {
      detectYoumod(158);
      frame(1, 1);
      stop();
      device.sendYoumodFinalWeight(36);
      device.disconnectSocket();
      void device.connectToSocket();
      socket.onopen({});
      detectYoumod(158);
      await tick(6000);
      expect(keyTeaValues()).toEqual([]);
    });
  });

  it('tells the machine nothing over key 221, which starves its Modbus queue', async () => {
    socket.onopen({});
    detectYoumod(158);
    await tick(5000);
    expect(socketSent().some((sent) => sent.key === 221)).toBeFalse();
  });
});
