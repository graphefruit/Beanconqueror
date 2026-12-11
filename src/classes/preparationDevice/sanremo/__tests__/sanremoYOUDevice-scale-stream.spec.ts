import { UILog } from '../../../../services/uiLog';
import { Preparation } from '../../../preparation/preparation';
import { SanremoYOUDevice } from '../sanremoYOUDevice';

describe('SanremoYOUDevice scale data for the barista mode', () => {
  let device: SanremoYOUDevice;
  let socket: {
    readyState: number;
    send: jasmine.Spy;
    close: jasmine.Spy;
    onmessage?: (event: { data: string }) => void;
    onopen?: (event: object) => void;
  };

  function frame(statusPhase: number, keyTea?: number) {
    socket.onmessage({
      data: JSON.stringify({
        status: 1,
        groupStatus: statusPhase ? 1 : 0,
        statusPhase,
        doses: keyTea === undefined ? undefined : { keyTea },
      }),
    });
  }
  function sent(): { key?: number; appScaleConnection?: number }[] {
    return socket.send.calls
      .allArgs()
      .map(
        ([data]) =>
          JSON.parse(data as string) as {
            key?: number;
            appScaleConnection?: number;
          },
      )
      .filter((data) => data.key === 221);
  }
  /** One call per 200 ms, as the brew sends with each weight. */
  function stream(times: number) {
    for (let i = 0; i < times; i++) {
      jasmine.clock().tick(200);
      device.sendActualWeightAndFlowDataToMachine(18.4, 1.9, 36);
    }
  }

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 11, 8, 0, 0));
    spyOn(UILog, 'getInstance').and.returnValue(
      jasmine.createSpyObj<UILog>('UILog', ['info', 'error']),
    );
    socket = {
      readyState: 1,
      send: jasmine.createSpy('send'),
      close: jasmine.createSpy('close'),
    };
    spyOn(window, 'WebSocket').and.returnValue(socket as unknown as WebSocket);
    device = new SanremoYOUDevice(undefined, {
      connectedPreparationDevice: { url: 'http://192.168.1.20' },
    } as unknown as Preparation);
    void device.connectToSocket();
    socket.onopen({});
  });

  afterEach(() => {
    device.disconnectSocket();
    jasmine.clock().uninstall();
  });

  it('tells the standard firmware once that the app is connected', () => {
    jasmine.clock().tick(1000);

    expect(sent()).toEqual([
      jasmine.objectContaining({ key: 221, appScaleConnection: 1 }),
    ]);
  });

  it('streams nothing to the standard firmware, during a shot or before', () => {
    jasmine.clock().tick(1000);
    socket.send.calls.reset();
    frame(0);
    stream(5);
    frame(1);
    stream(5);

    expect(sent()).toEqual([]);
  });

  it('streams weight and flow to YOUmod during a shot', () => {
    frame(0, 10920);
    jasmine.clock().tick(1000);
    socket.send.calls.reset();
    frame(1);
    stream(3);

    expect(sent().length).toBe(3);
    expect(sent()[0]).toEqual(
      jasmine.objectContaining({ key: 221, appScaleConnection: 2 }),
    );
  });
});
