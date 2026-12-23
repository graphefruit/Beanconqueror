import { Subject } from 'rxjs';

import type { LiveReading } from '../../../../stores/brews/live-view-rules';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';

/** The live pressure tile above the graph. */
describe('BrewBrewingGraphComponent live tiles', () => {
  let component: BrewBrewingGraphComponent;
  let tile: HTMLElement;
  let readings: Subject<LiveReading>;
  let pressureDevice: { updateZero: jasmine.Spy } | undefined;
  let connected: boolean;

  beforeEach(() => {
    tile = document.createElement('div');
    readings = new Subject();
    pressureDevice = {
      updateZero: jasmine.createSpy('updateZero').and.resolveTo(),
    };
    connected = true;
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        formText: new CoveredText(),
        pressureEl: { nativeElement: tile },
        readings,
        bleManager: { getPressureDevice: () => pressureDevice },
        pressureDeviceConnected: () => connected,
      },
    );
  });

  describe('pressure', () => {
    it('shows the live pressure with its unit bar', () => {
      component.setActualPressureInformation(0);

      expect(tile.textContent).toBe('0 bar');
    });

    it('hands the live pressure on to the live view', () => {
      const shown: LiveReading[] = [];
      readings.subscribe((reading) => shown.push(reading));

      component.setActualPressureInformation(8.5);
      component.setActualPressureInformation(9);

      expect(shown).toEqual([{ pressure: 8.5 }, { pressure: 9 }]);
    });

    it('sets a connected pressure sensor to zero when the tile is tapped', () => {
      component.resetPressure();

      expect(pressureDevice.updateZero).toHaveBeenCalledTimes(1);
    });

    it('does nothing on a tap without a connected pressure sensor', () => {
      connected = false;

      component.resetPressure();

      expect(pressureDevice.updateZero).not.toHaveBeenCalled();
    });

    it('carries on when the sensor cannot be set to zero', () => {
      pressureDevice.updateZero.and.throwError('gone');

      expect(() => component.resetPressure()).not.toThrow();
    });
  });
});
