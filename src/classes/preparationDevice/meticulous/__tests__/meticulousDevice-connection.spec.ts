import Api from '@meticulous-home/espresso-api';

import type { Preparation } from '../../../preparation/preparation';
import { MeticulousDevice } from '../meticulousDevice';

type Listener = (data?: unknown) => void;

const BREWING = {
  name: 'brewing',
  time: 12_500,
  extracting: true,
  loaded_profile: 'Classic',
  id: 'profile-1',
  sensors: { p: 8.9, f: 2.1, w: 18.4, g: 1.9, t: 92 },
};

/** The parts of a socket.io socket the device listens to. */
class FakeSocket {
  public disconnected = false;
  private readonly listeners = new Map<string, Listener>();

  public on(event: string, listener: Listener) {
    this.listeners.set(event, listener);
    return this;
  }

  public emit(event: string, data?: unknown) {
    this.listeners.get(event)?.(data);
  }
}

describe('Meticulous connection', () => {
  let device: MeticulousDevice;
  let socket: FakeSocket;
  let openSocket: jasmine.Spy;
  let closeSocket: jasmine.Spy;

  beforeEach(() => {
    socket = new FakeSocket();
    let opened: FakeSocket | undefined;
    openSocket = spyOn(Api.prototype, 'connectToSocket').and.callFake(() => {
      opened = socket;
    });
    spyOn(Api.prototype, 'getSocket').and.callFake(
      () => opened as unknown as ReturnType<Api['getSocket']>,
    );
    closeSocket = spyOn(Api.prototype, 'disconnectSocket').and.callFake(() => {
      opened = undefined;
    });

    const preparation = {
      connectedPreparationDevice: { url: 'http://meticulous.local' },
    } as unknown as Preparation;
    device = new MeticulousDevice(undefined, preparation);
  });

  it('opens the socket of the API client and resolves once it is connected', async () => {
    const connected = device.connectToSocket();
    socket.emit('connect');

    expect(await connected).toBeTrue();
    expect(openSocket).toHaveBeenCalledTimes(1);
    expect(device.isConnected()).toBeTrue();
  });

  it('reuses an open socket instead of opening a second one', async () => {
    const first = device.connectToSocket();
    socket.emit('connect');
    await first;

    expect(await device.connectToSocket()).toBeTrue();
    expect(openSocket).toHaveBeenCalledTimes(1);
  });

  it('resolves false and closes the socket when the machine cannot be reached', async () => {
    const connected = device.connectToSocket();
    socket.emit('connect_error', new Error('xhr poll error'));

    expect(await connected).toBeFalse();
    expect(closeSocket).toHaveBeenCalled();
    expect(device.isConnected()).toBeFalse();
  });

  it('takes the live values of each status event', async () => {
    const connected = device.connectToSocket();
    socket.emit('connect');
    await connected;

    socket.emit('status', BREWING);

    expect(device.getStatus()).toBe('brewing');
    expect(device.getPressure()).toBe(8.9);
    expect(device.getFlow()).toBe(2.1);
    expect(device.getWeight()).toBe(18.4);
    expect(device.getActualShotData().shotTime).toBe(12_500);
    expect(device.getActualShotData().extracting).toBeTrue();
  });

  it('names the profile of the last status, as another one can be loaded meanwhile', async () => {
    const connected = device.connectToSocket();
    socket.emit('connect');
    await connected;

    socket.emit('status', BREWING);
    socket.emit('status', {
      ...BREWING,
      loaded_profile: 'Long bloom',
      id: 'profile-2',
    });

    const { loaded_profile, profile_id } = device.getActualShotData();
    expect([loaded_profile, profile_id]).toEqual(['Long bloom', 'profile-2']);
  });

  it('closes the socket on disconnect', async () => {
    const connected = device.connectToSocket();
    socket.emit('connect');
    await connected;

    device.disconnectSocket();

    expect(closeSocket).toHaveBeenCalled();
    expect(device.isConnected()).toBeFalse();
  });

  it('rejects the connection check when the machine does not answer', async () => {
    spyOn(Api.prototype, 'getSettings').and.rejectWith(
      new Error('Network Error'),
    );

    await expectAsync(device.deviceConnected()).toBeRejected();
  });

  it('confirms the connection when the machine answers', async () => {
    spyOn(Api.prototype, 'getSettings').and.resolveTo(
      {} as Awaited<ReturnType<Api['getSettings']>>,
    );

    expect(await device.deviceConnected()).toBeTrue();
  });
});
