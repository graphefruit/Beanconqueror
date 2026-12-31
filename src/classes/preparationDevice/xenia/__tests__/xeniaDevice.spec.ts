import { UILog } from '../../../../services/uiLog';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { spyOnHttpRequests } from '../../../../test-utils/http-requests';
import { itKnownWrong } from '../../../../test-utils/known-wrong';
import { Preparation } from '../../../preparation/preparation';
import { XeniaDevice } from '../xeniaDevice';

const URL = 'http://xenia.test';
const FORM = 'application/x-www-form-urlencoded; charset=UTF-8';

/**
 * The requests a Xenia gets and how its answers are read. The driver asks
 * through CapacitorHttp and, for the stop, through fetch(); in a browser both
 * end at fetch(), the only part replaced here.
 */
describe('XeniaDevice on the wire', () => {
  let device: XeniaDevice;
  let fetch: jasmine.Spy;
  let logError: jasmine.Spy;

  const deviceWith = (customParams: Record<string, unknown> | undefined) =>
    new XeniaDevice(undefined, {
      connectedPreparationDevice: { url: URL, customParams },
    } as unknown as Preparation);
  const answer = (data: unknown, status = 200) => {
    fetch.and.callFake(() =>
      Promise.resolve({
        ok: status === 200,
        status,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: () => Promise.resolve(data),
      } as Response),
    );
  };
  /** What was asked for, without the address of the machine. */
  const requests = () =>
    (fetch.calls.allArgs() as [string, RequestInit][]).map(([url, init]) => {
      const headers = (init.headers ?? {}) as Record<string, string>;
      return [
        init.method,
        url.replace(URL, ''),
        ...(init.body ? [init.body, headers['Content-Type']] : []),
      ];
    });

  beforeEach(() => {
    installFakeClock();
    logError = jasmine.createSpy('error');
    spyOn(UILog, 'getInstance').and.returnValue({
      error: logError,
    } as unknown as UILog);
    fetch = spyOn(window, 'fetch');
    answer({});
    device = deviceWith({ apiVersion: 'V2' });
  });

  afterEach(() => uninstallFakeClock());

  /** Everything the app asks a Xenia for in turn. */
  const askEverything = async () => {
    await device.getOverview();
    await device.fetchAndSetDeviceTemperature();
    await advance();
    await device.getScripts();
    await device.startScript(3);
    await device.stopScript();
    await device.getLogs();
  };

  it('has one address for each request of its API', async () => {
    await askEverything();
    expect(requests()).toEqual([
      ['GET', '/api/v2/overview'],
      ['GET', '/api/v2/overview_single'],
      ['GET', '/api/v2/scripts/list'],
      ['POST', '/api/v2/scripts/execute', '{"ID":3}', FORM],
      ['GET', '/api/v2/scripts/stop'],
      ['GET', '/api/v2/log/messages'],
    ]);
  });

  it('has other ones in the first version of its API, which kept no log', async () => {
    device = deviceWith({ apiVersion: 'V1' });
    await askEverything();
    expect(requests()).toEqual([
      ['GET', '/overview'],
      ['GET', '/overview_single'],
      ['GET', '/scripts_list'],
      ['POST', '/execute_script', '{"ID":3}', 'application/json'],
      ['GET', '/stop_script'],
    ]);
    expect(await device.getLogs()).toBeUndefined();
  });

  it('counts as one with the second version when none is stored', async () => {
    device = deviceWith(undefined);
    await device.getOverview();
    expect(requests()).toEqual([['GET', '/api/v2/overview']]);
  });

  describe('its state', () => {
    it('is there when the overview tells a state', async () => {
      answer({ MA_STATUS: 0 });
      expect(await device.deviceConnected()).toBeTrue();
    });

    it('is not there for an answer without one', async () => {
      answer({ error: 'busy' });
      await expectAsync(device.deviceConnected()).toBeRejectedWithError(
        'Unexpected JSON response: {"error":"busy"}',
      );
    });

    it('is not there when nobody answers', async () => {
      fetch.and.rejectWith(new TypeError('Failed to fetch'));
      await expectAsync(device.deviceConnected()).toBeRejectedWithError(
        'Failed to fetch',
      );
      expect(logError).toHaveBeenCalled();
    });

    it('is waited for five seconds, so that a machine that is off does not hold the form up', async () => {
      const request = await spyOnHttpRequests();
      answer({ MA_STATUS: 1 });
      await device.deviceConnected();
      await device.isMachineTurnedOn();
      expect(
        request.calls.allArgs().map(([{ connectTimeout }]) => connectTimeout),
      ).toEqual([5000, 5000]);
    });

    it('says whether it is on, off when nobody answers', async () => {
      answer({ MA_STATUS: 1 });
      expect(await device.isMachineTurnedOn()).toBeTrue();
      answer({ MA_STATUS: 3 });
      expect(await device.isMachineTurnedOn()).toBeFalse();
      fetch.and.rejectWith(new TypeError('Failed to fetch'));
      expect(await device.isMachineTurnedOn()).toBeFalse();
    });
  });

  describe('its power', () => {
    for (const { on, action, status } of [
      { on: true, action: '1', status: 1 },
      { on: false, action: '0', status: 0 },
    ]) {
      const turn = () =>
        on ? device.turnOnMachine() : device.turnOffMachine();

      it(`is turned ${on ? 'on' : 'off'} with a request, and looked at half a second later`, async () => {
        answer({ MA_STATUS: status });
        const turned = turn();
        await advance(500);
        expect(await turned).toBeTrue();
        expect(requests()).toEqual([
          ['POST', '/api/v2/machine/control/', `{"action":"${action}"}`, FORM],
          ['GET', '/api/v2/overview'],
        ]);
      });

      it(`cannot be turned ${on ? 'on' : 'off'} when nobody answers or in the first version of the API`, async () => {
        fetch.and.rejectWith(new TypeError('Failed to fetch'));
        expect(await turn()).toBeFalse();
        fetch.calls.reset();
        device = deviceWith({ apiVersion: 'V1' });
        expect(await turn()).toBeFalse();
        expect(fetch).not.toHaveBeenCalled();
      });
    }
  });

  describe('its values', () => {
    it('are the temperature of the group and the pressure of the pump', async () => {
      answer({ BG_SENS_TEMP_A: 92.7, PU_SENS_PRESS: 8.6 });
      const read = jasmine.createSpy('read');
      await device.fetchPressureAndTemperature(read);
      expect(read).withContext('before the answer').not.toHaveBeenCalled();
      await advance();

      expect(read).toHaveBeenCalledTimes(1);
      expect([device.getPressure(), device.getTemperature()]).toEqual([
        8.6, 92.7,
      ]);
    });

    it('keep the temperature it is set to apart', async () => {
      answer({ BG_SET_TEMP: 93.4 });
      const read = jasmine.createSpy('read');
      await device.fetchAndSetDeviceTemperature(read);
      await advance();

      expect(read).toHaveBeenCalledTimes(1);
      expect(device.getDevicetemperature()).toBe(93.4);
      expect(device.getTemperature()).toBeUndefined();
    });

    it('stay as they were, with a line in the log, when nobody answers', async () => {
      answer({ BG_SENS_TEMP_A: 92.7, PU_SENS_PRESS: 8.6 });
      await device.fetchPressureAndTemperature();
      await advance();
      fetch.and.rejectWith(new TypeError('Failed to fetch'));
      const read = jasmine.createSpy('read');
      await device.fetchPressureAndTemperature(read);
      await device.fetchAndSetDeviceTemperature(read);
      await advance();

      expect(read).not.toHaveBeenCalled();
      expect(device.getPressure()).toBe(8.6);
      const logged = logError.calls.allArgs() as [message: string][];
      expect(logged.map(([message]) => message)).toEqual([
        'XeniaDevice: Error in getOverview():',
        'XeniaDevice: Error in fetchPressureAndTemperature():',
        'XeniaDevice: Error in fetchAndSetDeviceTemperature():',
      ]);
    });

    itKnownWrong(
      'stay as they were when it answers with an error',
      'they are gone, which the graph takes for 0',
      async () => {
        answer({ BG_SENS_TEMP_A: 92.7, PU_SENS_PRESS: 8.6 });
        await device.fetchPressureAndTemperature();
        await advance();
        answer({}, 500);
        await device.fetchPressureAndTemperature();
        await advance();
        expect([device.getPressure(), device.getTemperature()]).toEqual([
          8.6, 92.7,
        ]);
      },
    );
  });

  it('keeps the names of its scripts by their number', () => {
    device.mapScriptsAndSaveTemp({
      index_list: [3, 4],
      title_list: ['Bloom', 'Long pull'],
    });
    expect(device.scriptList).toEqual([
      { INDEX: 3, TITLE: 'Bloom' },
      { INDEX: 4, TITLE: 'Long pull' },
    ]);
    device.mapScriptsAndSaveTemp({ index_list: [], title_list: [] });
    expect(device.scriptList).toEqual([]);
  });

  it('rejects what it cannot ask the machine for, with a line in the log', async () => {
    fetch.and.rejectWith(new TypeError('Failed to fetch'));
    for (const ask of [
      () => device.getScripts() as Promise<unknown>,
      () => device.startScript(3) as Promise<unknown>,
      () => device.stopScript() as Promise<unknown>,
      () => device.getLogs() as Promise<unknown>,
    ]) {
      await expectAsync(ask()).toBeRejectedWithError('Failed to fetch');
    }
    expect(logError).toHaveBeenCalledTimes(4);
  });

  for (const { order, give } of [
    { order: 'a script', give: () => device.startScript(3) },
    { order: 'a stop', give: () => device.stopScript() },
  ] as { order: string; give: () => Promise<unknown> }[]) {
    it(`rejects ${order} that the machine answers with an error, and logs its status`, async () => {
      for (const status of [400, 404, 500, 503]) {
        answer({}, status);
        await expectAsync(give()).toBeRejectedWithError(
          `The machine answers with status ${status}`,
        );
      }
      expect(fetch).toHaveBeenCalledTimes(4);
      expect(logError).toHaveBeenCalledTimes(4);
    });

    it(`takes ${order} for done with every other answer`, async () => {
      for (const status of [200, 202, 204]) {
        answer({ result: 'ok' }, status);
        expect(await give()).toEqual({ result: 'ok' });
      }
      expect(logError).not.toHaveBeenCalled();
    });
  }

  it('keeps the logs of the machine only when that was chosen', () => {
    expect(device.getSaveLogfilesFromMachine()).toBeFalse();
    device = deviceWith({ saveLogfilesFromMachine: true });
    expect(device.getSaveLogfilesFromMachine()).toBeTrue();
  });
});
