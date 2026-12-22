import { EventEmitter, signal } from '@angular/core';

import { Brew } from '../../../../classes/brew/brew';
import { RefractionResultEvent } from '../../../../classes/devices/refractometerBluetoothDevice';
import { BrewBrewingComponent } from '../brew-brewing.component';

describe('BrewBrewingComponent refractometer', () => {
  let component: BrewBrewingComponent;
  let bleManager: jasmine.SpyObj<any>;
  let platform: jasmine.SpyObj<any>;

  beforeEach(() => {
    bleManager = jasmine.createSpyObj('CoffeeBluetoothDevicesService', [
      'getRefractometerDevice',
    ]);
    platform = jasmine.createSpyObj('Platform', ['is']);
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      bleManager,
      platform,
      data: new Brew(),
      uiLog: jasmine.createSpyObj('UILog', ['log']),
      uiAlert: jasmine.createSpyObj('UIAlert', {
        showLoadingSpinner: Promise.resolve(),
        hideLoadingSpinner: Promise.resolve(),
      }),
      uiToast: jasmine.createSpyObj('UIToast', ['showInfoToastBottom']),
    });
    spyOn(component, 'checkChanges').and.stub();
  });

  it('does not throw in the web build, where no refractometer exists', () => {
    platform.is.and.returnValue(false);
    bleManager.getRefractometerDevice.and.returnValue(null);

    expect(component.refractometerConnected()).toBeTrue();
    expect(() => component.attachToRefractometerChanges()).not.toThrow();
    expect(component.refractometerDeviceSubscription).toBeUndefined();
  });

  it('writes the TDS of a connected refractometer into the brew', async () => {
    platform.is.and.returnValue(true);
    const resultEvent = new EventEmitter<RefractionResultEvent>();
    bleManager.getRefractometerDevice.and.returnValue({
      resultEvent,
      getLastReading: () => ({ tds: 1.42, temp: 21 }),
    });

    component.attachToRefractometerChanges();
    resultEvent.emit(null);
    await Promise.resolve();

    expect(component.data.tds).toBe(1.42);
  });

  describe('a read asked of the refractometer', () => {
    let resultEvent: EventEmitter<RefractionResultEvent>;
    let requestRead: jasmine.Spy;

    beforeEach(() => {
      platform.is.and.returnValue(true);
      resultEvent = new EventEmitter<RefractionResultEvent>();
      requestRead = jasmine.createSpy('requestRead');
      bleManager.getRefractometerDevice.and.returnValue({
        resultEvent,
        requestRead,
      });
      jasmine.clock().install();
    });

    afterEach(() => jasmine.clock().uninstall());

    function uiAlert(): Record<string, jasmine.Spy> {
      return (component as unknown as { uiAlert: Record<string, jasmine.Spy> })
        .uiAlert;
    }

    it('shows the spinner until the result comes', async () => {
      await component.requestRefractometerRead();

      expect(uiAlert().showLoadingSpinner).toHaveBeenCalledBefore(requestRead);
      expect(requestRead).toHaveBeenCalledTimes(1);
      expect(uiAlert().hideLoadingSpinner).not.toHaveBeenCalled();

      resultEvent.emit(null);
      await Promise.resolve();
      expect(uiAlert().hideLoadingSpinner).toHaveBeenCalledTimes(1);
      expect(resultEvent.observed).toBeFalse();

      jasmine.clock().tick(5000);
      expect(uiAlert().hideLoadingSpinner).toHaveBeenCalledTimes(1);
    });

    it('hides the spinner after five seconds without a result', async () => {
      await component.requestRefractometerRead();

      jasmine.clock().tick(4999);
      expect(uiAlert().hideLoadingSpinner).not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      await Promise.resolve();

      expect(uiAlert().hideLoadingSpinner).toHaveBeenCalledTimes(1);
      expect(resultEvent.observed).toBeFalse();
    });

    it('asks nothing without a connected refractometer', async () => {
      bleManager.getRefractometerDevice.and.returnValue(null);

      await component.requestRefractometerRead();

      expect(uiAlert().showLoadingSpinner).not.toHaveBeenCalled();
    });
  });

  it('asks the app for a connected refractometer', () => {
    platform.is.and.returnValue(true);
    bleManager.getRefractometerDevice.and.returnValue(null);
    expect(component.refractometerConnected()).toBeFalse();

    bleManager.getRefractometerDevice.and.returnValue({});
    expect(component.refractometerConnected()).toBeTrue();
  });

  it('stops listening to the refractometer once', () => {
    const unsubscribe = jasmine.createSpy('unsubscribe');
    component.refractometerDeviceSubscription = { unsubscribe } as never;

    component.deattachToRefractometerChange();
    component.deattachToRefractometerChange();

    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(component.refractometerDeviceSubscription).toBeUndefined();
  });

  it('refreshes whether the refractometer is connected', () => {
    platform.is.and.returnValue(true);
    bleManager.getRefractometerDevice.and.returnValue({});
    const connected = signal(false);
    Object.assign(component, {
      uiRefractometerConnected: connected,
      uiHasWaterEntries: signal(false),
      uiWaterStorage: { getAllEntries: (): unknown[] => [] },
    });

    component.setUIParams();

    expect(connected()).toBeTrue();
  });
});
