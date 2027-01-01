import { TestBed } from '@angular/core/testing';

import { Capacitor } from '@capacitor/core';

import { UILog } from '../../../../services/uiLog';
import { UIToast } from '../../../../services/uiToast';
import { createMockUILog } from '../../../../test-utils/mock-services';
import { CAMERA_PLACE } from '../camera-place';
import { LiveCamera } from '../live-camera';

describe('the camera beside a live graph', () => {
  let camera: LiveCamera;
  let place: HTMLElement;
  let log: ReturnType<typeof createMockUILog>;
  let toasts: string[];
  let resized: () => void;
  let remove: jasmine.Spy;
  const disconnect = jasmine.createSpy('disconnect');
  let preview: jasmine.SpyObj<{
    start: (options: object) => Promise<unknown>;
    stop: () => Promise<unknown>;
    addListener: (event: string, listener: () => void) => Promise<unknown>;
    setPreviewSize: () => Promise<unknown>;
  }>;

  beforeEach(() => {
    jasmine.clock().install();
    log = createMockUILog();
    toasts = [];
    remove = jasmine.createSpy('remove').and.resolveTo();
    preview = jasmine.createSpyObj('preview', [
      'start',
      'stop',
      'addListener',
      'setPreviewSize',
    ]);
    preview.start.and.resolveTo();
    preview.stop.and.resolveTo();
    preview.setPreviewSize.and.resolveTo();
    preview.addListener.and.callFake((_event, listener) => {
      resized = listener;
      return Promise.resolve({ remove });
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: UILog, useValue: log },
        {
          provide: UIToast,
          useValue: {
            showErrorToast: (text: string) =>
              Promise.resolve(toasts.push(text)),
          },
        },
      ],
    });
    camera = TestBed.runInInjectionContext(
      () => new LiveCamera(preview as never),
    );
    place = document.createElement('div');
    place.id = CAMERA_PLACE;
    document.body.append(place);
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    place.remove();
  });

  const settled = async () => {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
  };
  const switchOn = async () => {
    await camera.toggle();
    jasmine.clock().tick(1000);
    await settled();
  };

  it('starts once its element stands, and follows the size of the screen', async () => {
    await camera.toggle();
    expect(camera.isOn()).toBeTrue();
    expect(preview.start).not.toHaveBeenCalled();

    jasmine.clock().tick(1000);
    await settled();
    expect(preview.start).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ parent: CAMERA_PLACE, disableAudio: true }),
    );
    expect(preview.addListener.calls.mostRecent().args[0]).toBe('screenResize');
    expect(() => resized()).not.toThrow();
    expect(camera.isOn()).toBeTrue();
  });

  it('does not start where somebody has switched it off again by then', async () => {
    await camera.toggle();
    await camera.toggle();
    jasmine.clock().tick(1000);
    await settled();

    expect(preview.start).not.toHaveBeenCalled();
    expect(camera.isOn()).toBeFalse();
  });

  it('is reported if it cannot start, as where its view has gone', async () => {
    place.remove();
    await switchOn();

    expect(log.errors).toEqual(['Camera could not be started']);
    expect(toasts).toEqual(['CAMERA_COULD_NOT_BE_STARTED']);
    expect(camera.isOn()).toBeFalse();
  });

  it('goes with its element as the view around that changes', async () => {
    let moves: () => void;
    const observer = { observe: jasmine.createSpy('observe'), disconnect };
    spyOn(window, 'ResizeObserver').and.callFake(function (told: () => void) {
      moves = told;
      return observer;
    } as never);
    spyOn(Capacitor, 'getPlatform').and.returnValue('ios');
    await switchOn();
    expect(observer.observe).toHaveBeenCalledOnceWith(place);

    moves();
    jasmine.clock().tick(500);
    await settled();
    expect(preview.setPreviewSize).toHaveBeenCalled();

    await camera.stop();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('is stopped where only its listener fails', async () => {
    preview.addListener.and.rejectWith(new Error('no listener'));
    await switchOn();

    expect(toasts).toEqual(['CAMERA_COULD_NOT_BE_STARTED']);
    expect(preview.stop).toHaveBeenCalledTimes(1);
  });

  it('stops with its listener, and once', async () => {
    await switchOn();
    await camera.stop();
    await camera.stop();

    expect(remove).toHaveBeenCalledTimes(1);
    expect(preview.stop).toHaveBeenCalledTimes(1);
    expect(camera.isOn()).toBeFalse();
  });

  it('stops with what has made it', async () => {
    await switchOn();
    TestBed.resetTestingModule();
    await settled();

    expect(preview.stop).toHaveBeenCalledTimes(1);
  });

  it('starts once where somebody switches it off and on again at once', async () => {
    await camera.toggle();
    jasmine.clock().tick(900);
    await camera.toggle();
    await camera.toggle();
    jasmine.clock().tick(900);
    await settled();
    expect(preview.start).not.toHaveBeenCalled();

    jasmine.clock().tick(1000);
    await settled();
    expect(preview.start).toHaveBeenCalledTimes(1);
    expect(camera.isOn()).toBeTrue();
  });

  describe('while the phone still asks whether it may', () => {
    let isRunning: boolean;
    let allow: () => void;

    beforeEach(async () => {
      isRunning = false;
      preview.start.and.callFake(
        () =>
          new Promise<void>((resolve) => {
            allow = () => {
              isRunning = true;
              resolve();
            };
          }),
      );
      // It refuses to stop what has not started yet.
      preview.stop.and.callFake(() => {
        if (!isRunning) {
          return Promise.reject(new Error('not started'));
        }
        isRunning = false;
        return Promise.resolve();
      });
      await switchOn();
    });

    it('ends with the start where it has been switched off by then', async () => {
      await camera.toggle();
      expect(camera.isOn()).toBeFalse();

      allow();
      await settled();
      expect(isRunning).toBeFalse();
      expect(log.errors).toEqual([]);
    });

    it('goes on where it has been switched on again', async () => {
      await camera.toggle();
      await switchOn();
      expect(preview.start).toHaveBeenCalledTimes(1);

      allow();
      await settled();
      expect([camera.isOn(), isRunning]).toEqual([true, true]);
    });
  });

  it('is off also where the phone does not stop it, which is logged', async () => {
    preview.stop.and.rejectWith(new Error('busy'));
    await switchOn();
    await camera.toggle();

    expect(log.errors).toEqual(['Camera could not be stopped']);
    expect(camera.isOn()).toBeFalse();
  });
});
