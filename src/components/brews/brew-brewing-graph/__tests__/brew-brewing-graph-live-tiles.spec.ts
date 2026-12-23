import { Subject } from 'rxjs';

import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { LiveReading } from '../../../../stores/brews/live-view-rules';
import { FakePressure } from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';
import { linkSensorsOf } from './link-sensors-of';

/** The live pressure tile above the graph. */
describe('BrewBrewingGraphComponent live tiles', () => {
  let component: BrewBrewingGraphComponent;
  let tile: HTMLElement;
  let readings: Subject<LiveReading>;
  let devices: DeviceState;
  let logged: unknown[];

  beforeEach(() => {
    tile = document.createElement('div');
    readings = new Subject();
    logged = [];
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        formText: new CoveredText(),
        pressureEl: { nativeElement: tile },
        readings,
        uiLog: { error: (...error: unknown[]) => logged.push(...error) },
        data: {
          getPreparation: () => ({
            style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
          }),
        },
        settings: {},
        brewComponent: { timer: { isTimerRunning: () => false } },
      },
    );
    devices = linkSensorsOf(component);
    component['sensorLinks'].open();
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
      const sensor = new FakePressure();
      const zero = spyOn(sensor, 'updateZero').and.resolveTo();
      devices.setPressureDevice(sensor);

      component.resetPressure();

      expect(zero).toHaveBeenCalledTimes(1);
    });

    it('does nothing on a tap without a connected pressure sensor', () => {
      expect(() => component.resetPressure()).not.toThrow();
    });

    it('carries on when the sensor cannot be set to zero', async () => {
      const gone = new Error('gone');
      const sensor = new FakePressure();
      spyOn(sensor, 'updateZero').and.rejectWith(gone);
      devices.setPressureDevice(sensor);

      component.resetPressure();
      await Promise.resolve();

      expect(logged).toEqual(['Pressure device - set to zero failed', gone]);
    });
  });
});
