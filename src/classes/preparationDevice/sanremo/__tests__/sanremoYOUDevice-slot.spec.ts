import { UILog } from '../../../../services/uiLog';
import { Preparation } from '../../../preparation/preparation';
import { SanremoApiError } from '../sanremo-api';
import { SanremoStopResult, SanremoYOUDevice } from '../sanremoYOUDevice';

describe('SanremoYOUDevice slot shots and the stop over cmd 3', () => {
  let device: SanremoYOUDevice;
  let fetch: jasmine.Spy;
  let socket: {
    readyState: number;
    send: jasmine.Spy;
    close: jasmine.Spy;
    onmessage?: (event: { data: string }) => void;
    onopen?: (event: object) => void;
  };
  let result: SanremoStopResult | undefined;

  function frame(groupStatus: number, statusPhase = 0, keyTea?: number) {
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
  /** A group temperature tag: the custom firmware reports itself. */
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
  function key220Sent(): boolean {
    return socket.send.calls
      .allArgs()
      .some(([data]) => (JSON.parse(data) as { key?: number }).key === 220);
  }
  // Reading an answer takes real tasks, which the mock clock does not run.
  const realSetTimeout = window.setTimeout.bind(window);
  async function flush() {
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => realSetTimeout(resolve, 0));
    }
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
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 5, 8, 0, 0));
    spyOn(UILog, 'getInstance').and.returnValue(
      jasmine.createSpyObj('UILog', ['info', 'error']),
    );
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
      connectedPreparationDevice: { url: 'http://192.168.1.20' },
    } as unknown as Preparation;
    device = new SanremoYOUDevice(undefined, preparation);
    void device.connectToSocket();
    result = undefined;
  });

  afterEach(() => {
    device.disconnectSocket();
    jasmine.clock().uninstall();
  });

  describe('starting a slot', () => {
    it('needs the custom firmware, which nothing is sent without', async () => {
      frame(0);
      expect(await failure(device.startSlot(12))).toBe('NOT_CUSTOM');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('sends cmd 2 with the slot index, place 12 being slot 11', async () => {
      detectYoumod();
      await device.startSlot(12);
      expect(keyTeaValues()).toEqual([244, 2, 11]);
    });

    it('refuses another place while a slot shot runs without a program', async () => {
      detectYoumod();
      await device.startSlot(12);
      frame(0, 2);
      fetch.calls.reset();
      expect(await failure(device.startSlot(13))).toBe('BREWING');
      expect(keyTeaValues()).toEqual([]);
    });

    for (const place of [0, 17, 2.5]) {
      it(`refuses place ${place}, which the brew cannot choose`, async () => {
        detectYoumod();
        expect(await failure(device.startSlot(place))).toBe('OUT_OF_RANGE');
        expect(fetch).not.toHaveBeenCalled();
      });
    }
  });

  describe('the shot reference', () => {
    it('is the slot when the shot shows within 6 s of its start', async () => {
      detectYoumod();
      await device.startSlot(12);
      jasmine.clock().tick(6000);
      frame(1, 1);
      expect(device.getShotReference()).toEqual({ kind: 'slot', slot: 12 });
    });

    it('is the program of groupStatus when no slot was started before', () => {
      frame(0);
      frame(2, 1);
      expect(device.getShotReference()).toEqual({
        kind: 'program',
        program: 2,
      });
    });

    it('is the program when the shot shows more than 6 s after the slot start', async () => {
      detectYoumod();
      await device.startSlot(12);
      jasmine.clock().tick(6001);
      frame(3, 1);
      expect(device.getShotReference()).toEqual({
        kind: 'program',
        program: 3,
      });
    });

    it('is not the slot when its start failed', async () => {
      detectYoumod();
      fetch.and.rejectWith(new Error('unreachable'));
      expect(await failure(device.startSlot(12))).toBe('UNREACHABLE');
      frame(1, 1);
      expect(device.getShotReference()).toEqual({
        kind: 'program',
        program: 1,
      });
    });

    it('is unknown without a program and without a started slot', () => {
      frame(0);
      frame(0, 2);
      expect(device.getShotReference()).toEqual({ kind: 'unknown' });
    });

    it('stays with the shot after it ended, for the brew to read', () => {
      frame(0);
      frame(4, 1);
      frame(0, 0);
      expect(device.getShotReference()).toEqual({
        kind: 'program',
        program: 4,
      });
    });
  });

  describe('the stop', () => {
    function stop() {
      void device.stopActualShot().then((_result) => (result = _result));
    }
    /** A reconnect: the tags pause during a shot, so YOUmod is not seen again yet. */
    function reconnect() {
      device.disconnectSocket();
      void device.connectToSocket();
      socket.onopen({});
    }

    it('goes over cmd 3 for a slot shot of a YOUmod without its revision, never over the toggling key 220', async () => {
      detectYoumod();
      await device.startSlot(12);
      frame(0, 2);
      fetch.calls.reset();

      stop();
      await flush();
      expect(keyTeaValues()).toEqual([244, 3, 1]);
      expect(key220Sent()).toBeFalse();

      jasmine.clock().tick(300);
      frame(0, 0);
      jasmine.clock().tick(2000);
      await flush();
      expect(result).toBe('confirmed');
    });

    it('goes over cmd 3 for a slot shot when YOUmod is not seen on this connection', async () => {
      detectYoumod();
      await device.startSlot(12);
      reconnect();
      frame(0, 2);
      fetch.calls.reset();

      stop();
      await flush();
      expect(keyTeaValues()).toEqual([244, 3, 1]);
      expect(key220Sent()).toBeFalse();
    });

    it('goes over cmd 3 for a program shot once the custom firmware was detected', async () => {
      detectYoumod();
      frame(1, 1);
      stop();
      await flush();
      expect(keyTeaValues()).toEqual([244, 3, 1]);
      expect(key220Sent()).toBeFalse();
    });

    it('stays with key 220 on the standard firmware', async () => {
      frame(0);
      frame(1, 1);
      stop();
      await flush();
      expect(keyTeaValues()).toEqual([]);
      expect(key220Sent()).toBeTrue();
    });

    it('reports a failed stop when cmd 3 cannot be sent', async () => {
      detectYoumod();
      await device.startSlot(12);
      reconnect();
      frame(0, 2);
      fetch.and.rejectWith(new Error('unreachable'));
      stop();
      await flush();
      expect(result).toBe('failed');
      expect(key220Sent()).toBeFalse();
    });

    it('resends cmd 3 at most once while the slot shot still runs', async () => {
      detectYoumod();
      await device.startSlot(12);
      reconnect();
      frame(0, 2);
      fetch.calls.reset();
      stop();
      await flush();
      for (let t = 0; t < 3000; t += 300) {
        jasmine.clock().tick(300);
        frame(0, 2);
      }
      await flush();
      expect(keyTeaValues()).toEqual([244, 3, 1, 244, 3, 1]);
    });
  });
});
