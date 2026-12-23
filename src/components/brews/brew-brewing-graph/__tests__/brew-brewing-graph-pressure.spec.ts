import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { FakePressure } from '../../../../stores/devices/__tests__/fake-devices';
import { settle, useFakeClock } from '../../../../test-utils/fake-clock';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';
import { linkSensorsOf } from './link-sensors-of';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/** What the pressure sensor is told then is in sensor-links-commands.spec.ts. */
describe('BrewBrewingGraphComponent when another method is chosen', () => {
  let component: BrewBrewingGraphComponent;
  let sensor: FakePressure;
  let style: PREPARATION_STYLE_TYPE;
  let running: boolean;
  let setUIParams: jasmine.Spy;
  let redrawGraph: jasmine.Spy;
  let logError: jasmine.Spy;

  useFakeClock();

  beforeEach(() => {
    style = ESPRESSO;
    running = false;
    sensor = new FakePressure();
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        data: { getPreparation: () => ({ style_type: style }) },
        brewComponent: { timer: { isTimerRunning: () => running } },
        settings: {
          pressure_threshold_active: true,
          pressure_threshold_bar: 0.5,
        },
        uiLog: { error: (logError = jasmine.createSpy('error')) },
      },
    );
    setUIParams = spyOn<any>(component, 'setUIParams').and.stub();
    redrawGraph = spyOn(component, 'redrawGraph').and.stub();
    linkSensorsOf(component).setPressureDevice(sensor);
    component['sensorLinks'].open();
  });

  afterEach(() => component['sensorLinks'].dispose());

  const choose = async (chosen: PREPARATION_STYLE_TYPE) => {
    style = chosen;
    await settle(component.preparationChanged());
  };

  it('draws the empty graph anew, whose pressure is there for an espresso only', async () => {
    await choose(POUR_OVER);
    expect(redrawGraph).toHaveBeenCalledTimes(1);
    expect(sensor.pressureChange.observed).toBeFalse();

    await choose(ESPRESSO);
    expect(redrawGraph).toHaveBeenCalledTimes(2);
    expect(setUIParams).toHaveBeenCalledTimes(2);
    // That is what starts the brew.
    expect(sensor.pressureChange.observed).toBeTrue();
  });

  it('keeps drawing a running brew as it is', async () => {
    running = true;
    await choose(POUR_OVER);
    expect(redrawGraph).not.toHaveBeenCalled();
    expect(setUIParams).toHaveBeenCalled();
  });

  it('logs what the sensor does not take, and goes on', async () => {
    const refused = new Error('write failed');
    spyOn(sensor, 'disableValueTransmission').and.rejectWith(refused);
    await choose(POUR_OVER);
    expect(logError).toHaveBeenCalledOnceWith(
      'Pressure device - disable transmission failed',
      refused,
    );
    expect(redrawGraph).toHaveBeenCalled();
  });
});

describe('BrewBrewingGraphComponent live tiles', () => {
  it('shows pressure and temperature with their unit', () => {
    const pressure = document.createElement('div');
    const temperature = document.createElement('div');
    const component: BrewBrewingGraphComponent = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        awaitsShot: signal(false),
        readings: new Subject(),
        formText: new CoveredText(),
        pressureEl: { nativeElement: pressure },
        temperatureEl: { nativeElement: temperature },
      },
    );

    component.setActualPressureInformation(0);
    component.setActualTemperatureInformation(92.5);

    expect(pressure.textContent).toBe('0 bar');
    expect(temperature.textContent).toBe('92.5 °C');
  });
});
