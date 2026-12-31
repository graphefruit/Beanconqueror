import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { UILog } from '../../../../services/uiLog';
import { Preparation } from '../../../preparation/preparation';
import { SanremoYOUDevice } from '../sanremoYOUDevice';

describe('SanremoYOUDevice start, keep-alive and frames', () => {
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
  function frame(data: object) {
    socket.onmessage({ data: JSON.stringify({ status: 1, ...data }) });
  }

  beforeEach(() => {
    spyOn(UILog, 'getInstance').and.returnValue(
      jasmine.createSpyObj('UILog', ['info', 'error']),
    );
    fetch = spyOn(window, 'fetch');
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

  describe('starting a program', () => {
    it('calls the start action of the chosen program', async () => {
      answer({ result: true });
      await device.startShot(SanremoYOUMode.PROFILE_P2_CONTROLLING);
      expect(String(fetch.calls.mostRecent().args[0])).toBe(
        'http://192.168.1.20/api/action/p2/start',
      );
    });

    it('rejects when the machine cannot be reached, so the brew can say so', async () => {
      fetch.and.rejectWith(new Error('connection refused'));
      await expectAsync(
        device.startShot(SanremoYOUMode.PROFILE_P1_CONTROLLING),
      ).toBeRejected();
    });

    it('rejects an HTTP error answer', async () => {
      answer({}, 500);
      await expectAsync(
        device.startShot(SanremoYOUMode.MANUAL_CONTROLLING),
      ).toBeRejected();
    });

    it('rejects a start the machine refuses', async () => {
      answer({ result: false });
      await expectAsync(
        device.startShot(SanremoYOUMode.PROFILE_P3_CONTROLLING),
      ).toBeRejected();
    });

    it('takes a start answer without a result', async () => {
      answer({});
      await expectAsync(
        device.startShot(SanremoYOUMode.PROFILE_P1_CONTROLLING),
      ).toBeResolved();
    });
  });

  describe('keep-alive', () => {
    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 11, 5, 8, 0, 0));
      void device.connectToSocket();
      socket.onopen({});
      socket.send.calls.reset();
    });

    afterEach(() => {
      device.disconnectSocket();
      jasmine.clock().uninstall();
    });

    it('is sent every 3 s, before the module drops a silent app after about 4 s', () => {
      frame({ groupStatus: 0 });
      jasmine.clock().tick(2999);
      expect(socket.send).not.toHaveBeenCalledWith('{}');

      frame({ groupStatus: 0 });
      jasmine.clock().tick(1);
      expect(socket.send).toHaveBeenCalledWith('{}');
    });
  });

  describe('pressure and flow of a frame', () => {
    beforeEach(() => {
      void device.connectToSocket();
    });

    it('are kept in the first frame of a shot', () => {
      frame({ groupStatus: 0, pumpPress: 10, realtimeFlow: 0 });
      frame({ groupStatus: 1, pumpPress: 90, realtimeFlow: 15 });

      expect(device.getActualShotData().pumpPress).toBe(9);
      expect(device.getActualShotData().realtimeFlow).toBe(1.5);
    });

    it('are 0 in the first frame without a shot, whatever the line pressure', () => {
      frame({ groupStatus: 1, pumpPress: 90, realtimeFlow: 15 });
      frame({ groupStatus: 0, pumpPress: 10, realtimeFlow: 3 });

      expect(device.getActualShotData().pumpPress).toBe(0);
      expect(device.getActualShotData().realtimeFlow).toBe(0);
    });
  });

  describe('the log of the app', () => {
    it('has every report as the machine sent it, also what the app does not read', () => {
      void device.connectToSocket();
      const reports = [
        '{"status":1,"groupStatus":0,"pumpPress":12,"tempBoilerCoffe":93}',
        '{"status":1,"groupStatus":1,"pumpPress":90,"counterVol":125,"new":[7]}',
        '{"key":220,"success":true}',
        '{"key":300}',
      ];

      reports.forEach((data) => socket.onmessage({ data }));

      const log = UILog.getInstance() as jasmine.SpyObj<UILog>;
      const told = log.info.calls
        .allArgs()
        .filter(([, what]) => what === 'Message from server:');
      expect(told.map(([, , report]) => report)).toEqual(reports);
    });
  });

  describe('standby', () => {
    it('names turnOffMachine in the log when the machine cannot be reached', async () => {
      fetch.and.rejectWith(new Error('connection refused'));
      expect(await device.turnOffMachine()).toBeFalse();
      const log = UILog.getInstance() as jasmine.SpyObj<UILog>;
      expect(log.error.calls.mostRecent().args).toEqual([
        'SanremoYOUDevice:',
        'Error in turnOffMachine():',
        jasmine.any(Error),
      ]);
    });
  });
});
