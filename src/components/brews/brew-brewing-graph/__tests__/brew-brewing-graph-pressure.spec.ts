import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import { makePressureDevice, PressureType } from '../../../../classes/devices';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { FakeBle } from '../../../../test-utils/fake-ble';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';

describe('BrewBrewingGraphComponent pressure device on preparation change', () => {
  let component: BrewBrewingGraphComponent;
  let bleManager: jasmine.SpyObj<any>;
  let setUIParams: jasmine.Spy;
  let redrawGraph: jasmine.Spy;
  let deattach: jasmine.Spy;
  let styleType: PREPARATION_STYLE_TYPE;
  let logError: jasmine.Spy;

  function pressureDevice(): jasmine.SpyObj<any> {
    return jasmine.createSpyObj('PressureDevice', {
      disableValueTransmission: Promise.resolve(),
      enableValueTransmission: Promise.resolve(),
      updateZero: undefined,
    });
  }

  beforeEach(() => {
    styleType = PREPARATION_STYLE_TYPE.ESPRESSO;
    bleManager = jasmine.createSpyObj('CoffeeBluetoothDevicesService', [
      'getPressureDevice',
    ]);
    bleManager.getPressureDevice.and.returnValue(null);
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        awaitsShot: signal(false),
        bleManager,
        // The browser reports every device as connected to preview the graph.
        platform: { is: () => false },
        data: {
          getPreparation: () => ({ style_type: styleType }),
        },
        brewComponent: {},
        settings: { pressure_threshold_active: false },
        uiLog: { error: (logError = jasmine.createSpy('error')) },
        changeDetectorRef: { markForCheck: () => undefined },
      },
    );
    deattach = spyOn(component, 'deattachToPressureChange').and.stub();
    setUIParams = spyOn<any>(component, 'setUIParams').and.stub();
    redrawGraph = spyOn(component, 'redrawGraph').and.stub();
  });

  it('switches to espresso without a pressure device', async () => {
    await expectAsync(component.preparationChanged()).toBeResolved();

    expect(setUIParams).toHaveBeenCalled();
  });

  it('restarts the transmission of a connected device', async () => {
    const device = pressureDevice();
    bleManager.getPressureDevice.and.returnValue(device);

    await component.preparationChanged();

    expect(device.disableValueTransmission).toHaveBeenCalled();
    expect(device.enableValueTransmission).toHaveBeenCalled();
  });

  it('leaves a device alone that disconnected during the restart', async () => {
    const device = pressureDevice();
    bleManager.getPressureDevice.and.returnValues(device, null);

    await component.preparationChanged();

    expect(device.enableValueTransmission).not.toHaveBeenCalled();
    expect(setUIParams).toHaveBeenCalled();
  });

  it('switches although the device rejects stopping the transmission', async () => {
    const device = pressureDevice();
    device.disableValueTransmission.and.rejectWith(new Error('write failed'));
    bleManager.getPressureDevice.and.returnValues(device, null);

    await expectAsync(component.preparationChanged()).toBeResolved();

    expect(setUIParams).toHaveBeenCalled();
  });

  it('switches although the device rejects starting the transmission', async () => {
    const device = pressureDevice();
    device.enableValueTransmission.and.rejectWith(new Error('write failed'));
    bleManager.getPressureDevice.and.returnValue(device);

    await expectAsync(component.preparationChanged()).toBeResolved();
    await Promise.resolve();

    expect(setUIParams).toHaveBeenCalled();
    expect(logError).toHaveBeenCalled();
  });

  it('attaches for the pressure start when switching from filter to espresso', async () => {
    const device = pressureDevice();
    bleManager.getPressureDevice.and.returnValue(device);
    component.settings.pressure_threshold_active = true;
    const attach = spyOn(component, 'attachToPressureChange').and.stub();

    await component.preparationChanged();

    expect(attach).toHaveBeenCalled();
    // The empty graph of the filter brew gets the pressure series.
    expect(redrawGraph).toHaveBeenCalled();
  });

  it('ends the pressure subscription when switching from espresso to filter', async () => {
    styleType = PREPARATION_STYLE_TYPE.POUR_OVER;
    const device = pressureDevice();
    bleManager.getPressureDevice.and.returnValue(device);

    await component.preparationChanged();

    expect(deattach).toHaveBeenCalled();
    expect(device.disableValueTransmission).toHaveBeenCalled();
    expect(redrawGraph).toHaveBeenCalled();
  });

  it('logs a filter switch the device rejects', async () => {
    styleType = PREPARATION_STYLE_TYPE.POUR_OVER;
    const device = pressureDevice();
    device.disableValueTransmission.and.rejectWith(new Error('write failed'));
    bleManager.getPressureDevice.and.returnValue(device);

    await component.preparationChanged();
    await Promise.resolve();

    expect(logError).toHaveBeenCalled();
  });

  describe('with the driver of the sensor', () => {
    const peripheral = { id: 'AA:BB', name: 'Sensor', rssi: -50 } as never;
    const ble = new FakeBle();

    beforeEach(() => {
      // Some sensors set themselves to zero a second after they connected.
      jasmine.clock().install();
      ble.install();
      styleType = PREPARATION_STYLE_TYPE.POUR_OVER;
    });

    afterEach(() => {
      ble.uninstall();
      jasmine.clock().uninstall();
    });

    for (const type of Object.values(PressureType)) {
      it(`switches from espresso to filter (${type})`, async () => {
        bleManager.getPressureDevice.and.returnValue(
          makePressureDevice(type, peripheral),
        );

        await expectAsync(component.preparationChanged()).toBeResolved();

        expect(redrawGraph).toHaveBeenCalled();
        expect(setUIParams).toHaveBeenCalled();
        expect(logError).not.toHaveBeenCalled();
      });
    }
  });

  it('keeps drawing a running brew as it is', async () => {
    Object.assign(component, {
      brewComponent: { timer: { isTimerRunning: () => true } },
    });

    await component.preparationChanged();

    expect(redrawGraph).not.toHaveBeenCalled();
    expect(setUIParams).toHaveBeenCalled();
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
