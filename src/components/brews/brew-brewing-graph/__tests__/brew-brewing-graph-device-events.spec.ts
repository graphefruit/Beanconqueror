import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import { linkScale } from '../../../../brew-session/__tests__/linked-scale';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { CoffeeBluetoothServiceEvent } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { recorderWith } from './recorder-with';

/**
 * Devices connect and go away while the form is open: the graph joins them
 * at the start and on each Bluetooth event, and lets go of the lost ones.
 */
describe('BrewBrewingGraphComponent device events', () => {
  let component: BrewBrewingGraphComponent;
  let events: Subject<CoffeeBluetoothServiceEvent>;
  let timerRunning: boolean;
  let style: PREPARATION_STYLE_TYPE;
  let connected: { scale: boolean; pressure: boolean; temperature: boolean };
  let checkChanges: jasmine.Spy;
  let spies: Record<string, jasmine.Spy>;

  const PRIVATE_METHODS = [
    'setScaleBack',
    'showScale',
    '__connectPressureDevice',
    '__connectTemperatureDevice',
    'toggleGraphElementsOnBaristaMode',
    'setUIParams',
  ] as const;
  const PUBLIC_METHODS = [
    'redrawGraph',
    'deattachToWeightChange',
    'deattachToFlowChange',
    'deattachToTextToSpeedChange',
    'deattachToPressureChange',
    'deattachToTemperatureChange',
  ] as const;

  const spy = (_method: string): jasmine.Spy => spies[_method];

  async function start(): Promise<void> {
    component['listenToScale']();
    await component.instance();
  }

  beforeEach(() => {
    // Each event updates the tiles in a timeout; a mock clock drops the
    // timeouts left over, so none runs after the spies are gone.
    jasmine.clock().install();
    events = new Subject();
    timerRunning = false;
    style = PREPARATION_STYLE_TYPE.ESPRESSO;
    connected = { scale: false, pressure: false, temperature: false };
    checkChanges = jasmine.createSpy('checkChanges');
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        isEdit: false,
        ...recorderWith(),
        data: { getPreparation: () => ({ style_type: style }) },
        bleManager: { attachOnEvent: () => events },
        scaleLink: linkScale(null).link,
        brewComponent: {
          timer: { isTimerRunning: () => timerRunning },
          checkChanges,
        },
        iconColSize: signal(2),
      },
    ) as BrewBrewingGraphComponent;
    const internals = component as unknown as Record<string, () => unknown>;
    spies = {};
    for (const method of [...PRIVATE_METHODS, ...PUBLIC_METHODS]) {
      spies[method] = spyOn(internals, method).and.returnValue(undefined);
    }
    spy('setScaleBack').and.resolveTo(true);
    spyOn(internals, 'tileColumns').and.returnValue(3);
    spyOn(component, 'smartScaleConnected').and.callFake(() => connected.scale);
    spyOn(component, 'pressureDeviceConnected').and.callFake(
      () => connected.pressure,
    );
    spyOn(component, 'temperatureDeviceConnected').and.callFake(
      () => connected.temperature,
    );
  });

  afterEach(() => {
    component.bluetoothSubscription?.unsubscribe();
    component['scaleSubscription']?.unsubscribe();
    component['scaleLink'].dispose();
    jasmine.clock().uninstall();
  });

  it('joins the devices that are connected when the graph starts', async () => {
    connected = { scale: true, pressure: true, temperature: true };

    await start();

    expect(spy('setScaleBack')).toHaveBeenCalledTimes(1);
    expect(spy('showScale')).toHaveBeenCalledTimes(1);
    expect(spy('__connectPressureDevice')).toHaveBeenCalledOnceWith(true);
    expect(spy('__connectTemperatureDevice')).toHaveBeenCalledOnceWith(true);
    expect(spy('redrawGraph')).toHaveBeenCalledTimes(1);
  });

  it('leaves the pressure out of a brew that is no espresso', async () => {
    connected.pressure = true;
    style = PREPARATION_STYLE_TYPE.POUR_OVER;

    await start();

    expect(spy('__connectPressureDevice')).not.toHaveBeenCalled();
    expect(spy('redrawGraph')).not.toHaveBeenCalled();
  });

  it('shows a scale that connects later without a word to it, and draws anew', async () => {
    await start();

    events.next(CoffeeBluetoothServiceEvent.CONNECTED_SCALE);

    expect(spy('showScale')).toHaveBeenCalledTimes(1);
    expect(spy('setScaleBack')).not.toHaveBeenCalled();
    expect(spy('redrawGraph')).toHaveBeenCalledTimes(1);
    expect(checkChanges).toHaveBeenCalledTimes(1);
  });

  for (const [event, method] of [
    [CoffeeBluetoothServiceEvent.CONNECTED_PRESSURE, '__connectPressureDevice'],
    [
      CoffeeBluetoothServiceEvent.CONNECTED_TEMPERATURE,
      '__connectTemperatureDevice',
    ],
  ] as const) {
    it(`joins a device that connects later (${event}) and draws anew`, async () => {
      await start();

      events.next(event);

      expect(spy(method)).toHaveBeenCalledOnceWith(false);
      expect(spy('redrawGraph')).toHaveBeenCalledTimes(1);
      expect(checkChanges).toHaveBeenCalledTimes(1);
    });
  }

  it('keeps the drawing of a running brew when a device connects', async () => {
    await start();
    timerRunning = true;

    events.next(CoffeeBluetoothServiceEvent.CONNECTED_PRESSURE);

    expect(spy('__connectPressureDevice')).toHaveBeenCalledOnceWith(false);
    expect(spy('redrawGraph')).not.toHaveBeenCalled();
  });

  it('says no weight any more of a scale that went away, and leaves the drawing', async () => {
    await start();

    events.next(CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE);

    expect(spy('deattachToTextToSpeedChange')).toHaveBeenCalledTimes(1);
    expect(spy('redrawGraph')).not.toHaveBeenCalled();
  });

  it('lets go of a pressure and a temperature device that went away', async () => {
    await start();

    events.next(CoffeeBluetoothServiceEvent.DISCONNECTED_PRESSURE);
    events.next(CoffeeBluetoothServiceEvent.DISCONNECTED_TEMPERATURE);

    expect(spy('deattachToPressureChange')).toHaveBeenCalledTimes(1);
    expect(spy('deattachToTemperatureChange')).toHaveBeenCalledTimes(1);
    expect(spy('deattachToTextToSpeedChange')).not.toHaveBeenCalled();
  });

  it('updates the tiles shortly after a device event', async () => {
    await start();

    events.next(CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE);
    jasmine.clock().tick(200);

    expect(
      (component as unknown as { iconColSize: () => number }).iconColSize(),
    ).toBe(3);
    expect(spy('setUIParams')).toHaveBeenCalledTimes(1);
  });
});
