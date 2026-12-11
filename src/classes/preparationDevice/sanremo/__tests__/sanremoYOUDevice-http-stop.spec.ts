import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { UILog } from '../../../../services/uiLog';
import { Preparation } from '../../../preparation/preparation';
import { SanremoYOUDevice } from '../sanremoYOUDevice';

describe('SanremoYOUDevice stop over HTTP', () => {
  let device: SanremoYOUDevice;
  let fetch: jasmine.Spy;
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
  function stops(): string[] {
    return fetch.calls
      .allArgs()
      .map(([url]) => String(url))
      .filter((url) => url.endsWith('/stop'));
  }
  function sentKeys(): number[] {
    return socket.send.calls
      .allArgs()
      .map(([data]) => (JSON.parse(data as string) as { key?: number }).key);
  }
  function report(groupStatus: number, statusPhase = 1) {
    socket.onmessage({
      data: JSON.stringify({ status: 1, groupStatus, statusPhase }),
    });
  }
  function stopResultAfter(ms: number): Promise<string | undefined> {
    let result: string | undefined;
    void device.stopActualShot().then((value) => (result = value));
    jasmine.clock().tick(ms);
    return Promise.resolve().then(() => result);
  }

  beforeEach(async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 11, 8, 0, 0));
    spyOn(UILog, 'getInstance').and.returnValue(
      jasmine.createSpyObj<UILog>('UILog', ['info', 'error']),
    );
    fetch = spyOn(window, 'fetch');
    answer({ result: true });
    socket = {
      readyState: 0,
      send: jasmine.createSpy('send'),
      close: jasmine.createSpy('close'),
    };
    spyOn(window, 'WebSocket').and.returnValue(socket as unknown as WebSocket);
    device = new SanremoYOUDevice(undefined, {
      connectedPreparationDevice: { url: 'http://192.168.1.20' },
    } as unknown as Preparation);
    void device.connectToSocket();
    await device.startShot(SanremoYOUMode.PROFILE_P2_CONTROLLING);
  });

  afterEach(() => {
    device.disconnectSocket();
    jasmine.clock().uninstall();
  });

  it('stops a shot it started over HTTP at once while the socket is reconnecting', async () => {
    expect(await device.stopActualShot()).toBe('sent_over_http');

    expect(stops()).toEqual(['http://192.168.1.20/api/action/p2/stop']);
    expect(socket.send).not.toHaveBeenCalled();
  });

  it('stops over HTTP when the socket is closed', async () => {
    socket.readyState = 3;

    expect(await device.stopActualShot()).toBe('sent_over_http');
    expect(stops()).toEqual(['http://192.168.1.20/api/action/p2/stop']);
  });

  it('stops with the program it started', async () => {
    await device.startShot(SanremoYOUMode.MANUAL_CONTROLLING);

    await device.stopActualShot();
    expect(stops()).toEqual(['http://192.168.1.20/api/action/man/stop']);
  });

  it('sends no key 220 on top when the socket comes back with the shot still shown', async () => {
    const first = await device.stopActualShot();
    socket.readyState = 1;
    socket.onopen({});
    report(2);

    expect(await device.stopActualShot()).toBe(first);
    jasmine.clock().tick(1000);
    expect(sentKeys()).not.toContain(220);
    expect(stops().length).toBe(1);
  });

  it('reports a refused or unreachable stop as failed', async () => {
    answer({ result: false });
    expect(await device.stopActualShot()).toBe('failed');

    answer({ result: true });
    await device.startShot(SanremoYOUMode.PROFILE_P2_CONTROLLING);
    fetch.and.rejectWith(new TypeError('Failed to fetch'));
    expect(await device.stopActualShot()).toBe('failed');
  });

  it('sends the stop over HTTP again after one that failed', async () => {
    fetch.and.rejectWith(new TypeError('Failed to fetch'));
    expect(await device.stopActualShot()).toBe('failed');

    answer({ result: true });
    expect(await device.stopActualShot()).toBe('sent_over_http');
    expect(stops().length).toBe(2);
  });

  it('stops over HTTP at once while the open socket has not reported yet', async () => {
    socket.readyState = 1;
    socket.onopen({});

    expect(await device.stopActualShot()).toBe('sent_over_http');
    expect(sentKeys()).not.toContain(220);
  });

  it('does not stop a program whose start the machine refused', async () => {
    answer({ result: false });
    await expectAsync(
      device.startShot(SanremoYOUMode.MANUAL_CONTROLLING),
    ).toBeRejected();

    expect(await stopResultAfter(5000)).toBe('not_connected');
    expect(stops()).toEqual([]);
  });

  it('does not stop a later shot as the program that ended by itself', async () => {
    socket.readyState = 1;
    socket.onopen({});
    report(2);
    report(0, 0);
    socket.readyState = 0;

    expect(await stopResultAfter(5000)).toBe('not_connected');
    expect(stops()).toEqual([]);
  });

  it('forgets the started program when another brew takes the machine', async () => {
    device.forgetStartedShot();

    expect(await stopResultAfter(5000)).toBe('not_connected');
    expect(stops()).toEqual([]);
  });

  it('stops over the socket while it is open', async () => {
    socket.readyState = 1;
    socket.onopen({});
    report(2);

    void device.stopActualShot();

    expect(sentKeys()).toEqual([220]);
    expect(stops()).toEqual([]);
  });

  it('waits for the reconnect as before for a shot the machine started itself', async () => {
    device.disconnectSocket();
    device = new SanremoYOUDevice(undefined, {
      connectedPreparationDevice: { url: 'http://192.168.1.20' },
    } as unknown as Preparation);
    void device.connectToSocket();
    let result: string | undefined;
    void device.stopActualShot().then((value) => (result = value));

    jasmine.clock().tick(5000);
    await Promise.resolve();
    expect(result).toBe('not_connected');
    expect(stops()).toEqual([]);
  });
});
