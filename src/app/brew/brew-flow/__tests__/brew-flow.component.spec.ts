import { signal } from '@angular/core';

import { Subscription } from 'rxjs';

import { FakeLiveBrew } from '../../../../test-utils/fake-live-brew';
import { BrewFlowComponent } from '../brew-flow.component';

describe('BrewFlowComponent', () => {
  it('reports a camera that cannot be started and hides its column', async () => {
    jasmine.clock().install();
    try {
      const showErrorToast = jasmine
        .createSpy('showErrorToast')
        .and.resolveTo();
      const error = jasmine.createSpy('error');
      const component: BrewFlowComponent = Object.assign(
        Object.create(BrewFlowComponent.prototype),
        {
          cameraVisible: signal(false),
          uiToast: { showErrorToast },
          uiLog: { error },
        },
      );

      // The column of the camera is not there, as when the view went away.
      await component.toggleCamera();
      jasmine.clock().tick(1000);
      jasmine.clock().uninstall();
      await new Promise((resolve) => setTimeout(resolve));

      expect(error).toHaveBeenCalled();
      expect(showErrorToast).toHaveBeenCalledOnceWith(
        'CAMERA_COULD_NOT_BE_STARTED',
      );
      expect(component.cameraVisible()).toBeFalse();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  describe('the maximized graph', () => {
    let content: HTMLDivElement;
    let tiles: HTMLDivElement;
    let container: HTMLDivElement;
    let brew: FakeLiveBrew;
    let component: BrewFlowComponent;

    /** Waits until the ResizeObserver has reported the current sizes. */
    function observed(): Promise<void> {
      return new Promise((resolve) =>
        requestAnimationFrame(() => setTimeout(resolve)),
      );
    }

    beforeEach(() => {
      content = document.createElement('div');
      content.style.height = '600px';
      tiles = document.createElement('div');
      tiles.style.height = '100px';
      container = document.createElement('div');
      container.style.width = '300px';
      content.append(tiles, container);
      document.body.append(content);
      brew = new FakeLiveBrew();
      const ref = <T extends HTMLElement>(nativeElement: T) => ({
        nativeElement,
      });
      component = Object.assign(Object.create(BrewFlowComponent.prototype), {
        brew: () => brew,
        dripTaken: signal(false),
        language: () => 'en',
        settings: { brew_milliseconds: false },
        timerElement: () => undefined,
        brewFlowContent: ref(content),
        informationContainer: ref(tiles),
        brewFlowContainer: ref(container),
        modalController: jasmine.createSpyObj('modal', ['dismiss']),
        releaseBack: () => undefined,
        enter: () => undefined,
        stops: new Subscription(),
        destroyRef: { onDestroy: () => () => undefined },
        cameraVisible: signal(false),
      });
    });

    afterEach(() => {
      component.ngOnDestroy();
      content.remove();
    });

    it('draws below the tiles, at the width of its column', async () => {
      await component.ionViewDidEnter();

      expect(brew.graph.show).toHaveBeenCalledOnceWith(container, 300, 500);
    });

    it('follows the size of the view, e.g. when the tiles are hidden', async () => {
      await component.ionViewDidEnter();
      await observed();
      brew.graph.resize.calls.reset();

      tiles.style.height = '0px';
      container.style.width = '175px';
      await observed();

      expect(brew.graph.resize).toHaveBeenCalledWith(175, 600);
    });

    it('writes the readings and the time into their tiles', async () => {
      const place = (name: string) => {
        const element = document.createElement('span');
        element.dataset['value'] = name;
        tiles.append(element);
        return element;
      };
      const [pressure, temperature, drip] = [
        place('pressure'),
        place('temperature'),
        place('dripTime'),
      ];
      await component.ionViewDidEnter();

      brew.readings$.next({ pressure: 2 });
      brew.readings$.next({ temperature: 93 });
      expect(pressure.textContent).toBe('2.0');
      expect(temperature.textContent).toBe('93');

      brew.firstDripAt = 8;
      brew.tick(20);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(drip.textContent).toBe('0:12');
    });

    it('shows the hours of a brew that runs past an hour', async () => {
      const time = document.createElement('span');
      Object.assign(component, {
        timerElement: () => ({ nativeElement: time }),
      });
      await component.ionViewDidEnter();

      brew.tick(3661);
      await new Promise((resolve) => requestAnimationFrame(resolve));

      expect(time.textContent).toBe('1:01:01');
    });

    it('lets go of its graph when closed and sizes nothing after', async () => {
      await component.ionViewDidEnter();
      await observed();

      component.dismiss();
      brew.graph.resize.calls.reset();
      container.style.width = '200px';
      await observed();

      expect(brew.graph.close).toHaveBeenCalled();
      expect(brew.graph.resize).not.toHaveBeenCalled();
    });
  });
});
