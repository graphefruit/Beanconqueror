import { UIAlert } from '../../../../services/uiAlert';
import { UILog } from '../../../../services/uiLog';
import { Preparation } from '../../../preparation/preparation';
import { SanremoYOUDevice } from '../sanremoYOUDevice';

interface FakeSocket {
  readyState: number;
  send: jasmine.Spy;
  close: jasmine.Spy;
  onclose?: (event: object) => void;
}

describe('SanremoYOUDevice reconnect', () => {
  let device: SanremoYOUDevice;
  let sockets: FakeSocket[];
  let opened: jasmine.Spy;
  let ask: jasmine.Spy;

  /** The socket made last fails at once, as at a machine that is off. */
  function failLast() {
    sockets[opened.calls.count() - 1].onclose?.({});
  }

  /** Lets the device run through its ten quick tries. */
  function exhaust() {
    for (let tries = 0; tries <= 10; tries++) {
      failLast();
      jasmine.clock().tick(4000);
    }
    failLast();
  }

  beforeEach(() => {
    jasmine.clock().install();
    spyOn(UILog, 'getInstance').and.returnValue(
      jasmine.createSpyObj('UILog', ['info', 'error']),
    );
    ask = jasmine.createSpy('ask').and.resolveTo('NO');
    spyOn(UIAlert, 'getInstance').and.returnValue({
      showConfirmWithYesNoTranslation: ask,
    } as unknown as UIAlert);
    // Made ahead: a spy called with new cannot run an arrow function.
    // Never stuck while connecting: each test fails its sockets itself.
    const made = Array.from({ length: 20 }, (): FakeSocket => ({
      readyState: 1,
      send: jasmine.createSpy('send'),
      close: jasmine.createSpy('close'),
    }));
    opened = spyOn(window, 'WebSocket').and.returnValues(
      ...(made as unknown as WebSocket[]),
    );
    sockets = made;
    const preparation = {
      connectedPreparationDevice: { url: 'http://192.168.1.20' },
    } as unknown as Preparation;
    device = new SanremoYOUDevice(undefined, preparation);
  });

  afterEach(() => {
    device.disconnectSocket();
    jasmine.clock().uninstall();
  });

  it('stops trying once the socket was closed on purpose', () => {
    void device.connectToSocket();
    failLast();
    device.disconnectSocket();

    jasmine.clock().tick(60_000);

    expect(opened.calls.count()).toBe(1);
  });

  it('asks the user after its quick tries by default', () => {
    void device.connectToSocket();
    exhaust();

    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('keeps trying every 10 s without asking when nobody is to be asked', () => {
    device.askToReconnect = false;
    void device.connectToSocket();
    exhaust();
    const made = opened.calls.count();

    jasmine.clock().tick(9999);
    expect(opened.calls.count()).toBe(made);
    jasmine.clock().tick(1);
    expect(opened.calls.count()).toBe(made + 1);
    failLast();
    jasmine.clock().tick(10_000);
    expect(opened.calls.count()).toBe(made + 2);
    expect(ask).not.toHaveBeenCalled();
  });

  it('does not open a second socket when asked to connect while a retry waits', () => {
    void device.connectToSocket();
    failLast();
    void device.connectToSocket();

    jasmine.clock().tick(4000);

    expect(opened.calls.count()).toBe(2);
  });
});
