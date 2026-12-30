import { itKnownWrong } from '../../../../test-utils/known-wrong';
import { Preparation } from '../../../preparation/preparation';
import { MeticulousDevice } from '../meticulousDevice';

const URL = 'http://meticulous.test';

/**
 * The requests a Meticulous gets, through the client of its maker, so that a
 * new version of the client that asks for something else is noticed.
 */
describe('MeticulousDevice on the wire', () => {
  let device: MeticulousDevice;
  let requests: string[];
  let status: number;
  let data: unknown;

  beforeEach(() => {
    requests = [];
    status = 200;
    data = {};
    spyOn(XMLHttpRequest.prototype, 'open').and.callFake(
      (method: string, url: string | globalThis.URL) => {
        requests.push(`${method} ${String(url)}`);
      },
    );
    spyOn(XMLHttpRequest.prototype, 'setRequestHeader');
    spyOn(XMLHttpRequest.prototype, 'getAllResponseHeaders').and.returnValue(
      'content-type: application/json',
    );
    spyOn(XMLHttpRequest.prototype, 'send').and.callFake(function (
      this: XMLHttpRequest,
    ) {
      Object.defineProperties(this, {
        status: { value: status },
        responseText: { value: JSON.stringify(data) },
      });
      this.onloadend?.(new ProgressEvent('loadend'));
    });
    device = new MeticulousDevice(undefined, {
      connectedPreparationDevice: { url: URL },
    } as unknown as Preparation);
  });

  it('loads a profile by its id, then starts it', async () => {
    data = { id: 'evening', name: 'Evening' };
    expect(await device.loadProfileByID('evening')).toEqual(
      jasmine.objectContaining({ name: 'Evening' }),
    );
    await device.startExecute();
    expect(requests).toEqual([
      `GET ${URL}/api/v1/profile/load/evening`,
      `GET ${URL}/api/v1/action/start`,
    ]);
  });

  it('lists its profiles once', async () => {
    data = [{ id: 'morning' }, { id: 'evening' }];
    await device.loadProfiles();
    await device.loadProfiles();
    expect(device.getProfiles().map(({ id }) => id)).toEqual([
      'morning',
      'evening',
    ]);
    expect(requests).toEqual([`GET ${URL}/api/v1/profile/list`]);
  });

  it('is there when it answers for its settings', async () => {
    expect(await device.deviceConnected()).toBeTrue();
    expect(requests).toEqual([`GET ${URL}/api/v1/settings/`]);
    status = 500;
    await expectAsync(device.deviceConnected()).toBeRejected();
  });

  it('has no profile to show for one it does not load', async () => {
    status = 404;
    expect(await device.loadProfileByID('gone')).toBeUndefined();
    expect(await device.getProfile('gone')).toBeUndefined();
    await device.loadProfiles();
    expect(device.getProfiles()).toEqual([]);
  });

  itKnownWrong(
    'rejects a start the machine does not take',
    'it resolves as one that worked',
    async () => {
      status = 409;
      await expectAsync(device.startExecute()).toBeRejected();
    },
  );
});
