import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';
import { linkSensorsOf } from './link-sensors-of';
import { sourcesWith } from './sources-with';

/** What the pressure sensor is told then is in the specs of whole brews and of SensorLinks. */
describe('BrewBrewingGraphComponent when another method is chosen', () => {
  let component: BrewBrewingGraphComponent;
  let running: boolean;
  let setUIParams: jasmine.Spy;
  let redrawGraph: jasmine.Spy;

  beforeEach(() => {
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        brewComponent: { timer: { isTimerRunning: () => running } },
        ...sourcesWith(),
      },
    );
    setUIParams = spyOn<any>(component, 'setUIParams').and.stub();
    redrawGraph = spyOn(component, 'redrawGraph').and.stub();
    linkSensorsOf(component);
  });

  it('draws the empty graph anew, whose pressure is there for an espresso only', async () => {
    running = false;
    await component.preparationChanged();
    expect(redrawGraph).toHaveBeenCalledTimes(1);
    expect(setUIParams).toHaveBeenCalledTimes(1);
  });

  it('keeps drawing a running brew as it is', async () => {
    running = true;
    await component.preparationChanged();
    expect(redrawGraph).not.toHaveBeenCalled();
    expect(setUIParams).toHaveBeenCalledTimes(1);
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
