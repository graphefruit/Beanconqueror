import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import { Brew } from '../../../../classes/brew/brew';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import { BrewBrewingComponent } from '../../../../components/brews/brew-brewing/brew-brewing.component';
import {
  NEW_TIMER_STATUS,
  TimerStatus,
} from '../../../../components/timer/timer-status';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { BrewFlowComponent } from '../brew-flow.component';

interface Shown {
  scale: boolean;
  pressure: boolean;
  temperature: boolean;
}

interface Machine {
  connected: boolean;
  type: PreparationDeviceType;
}

describe('BrewFlowComponent from signals', () => {
  let fixture: ComponentFixture<BrewFlowComponent>;
  let shown: ReturnType<typeof signal<Shown>>;
  let machine: ReturnType<typeof signal<Machine>>;
  let status: ReturnType<typeof signal<TimerStatus>>;
  let ratio: ReturnType<typeof signal<string>>;
  let backButton: Subscription;
  let backHandler: () => void;
  let dismiss: jasmine.Spy;
  let error: jasmine.Spy;

  beforeEach(() => {
    shown = signal({ scale: false, pressure: false, temperature: false });
    machine = signal({ connected: false, type: PreparationDeviceType.NONE });
    status = signal(NEW_TIMER_STATUS);
    ratio = signal('1 / 2.00');
    backButton = new Subscription();
    dismiss = jasmine.createSpy('dismiss');
    error = jasmine.createSpy('error');
    const settingsStorage = jasmine.createSpyObj('UISettingsStorage', [
      'getSettings',
    ]);
    settingsStorage.getSettings.and.returnValue(new Settings());
    TestBed.configureTestingModule({
      imports: [BrewFlowComponent],
      providers: [
        provideTranslateService(),
        {
          provide: ModalController,
          useValue: { dismiss },
        },
        {
          provide: UIHelper,
          useValue: {
            toFixedIfNecessary: (value: number, digits: number) =>
              +value.toFixed(digits),
          },
        },
        { provide: UISettingsStorage, useValue: settingsStorage },
        { provide: UILog, useValue: { error } },
        { provide: UIToast, useValue: {} },
        { provide: CoffeeBluetoothDevicesService, useValue: {} },
        {
          provide: Platform,
          useValue: {
            backButton: {
              subscribeWithPriority: (
                _priority: number,
                handler: () => void,
              ) => {
                backHandler = handler;
                return backButton;
              },
            },
            is: () => false,
          },
        },
      ],
    });
    // Plain elements instead of the Ionic components, which would load icons.
    TestBed.overrideComponent(BrewFlowComponent, {
      set: {
        imports: [TranslatePipe],
        schemas: [CUSTOM_ELEMENTS_SCHEMA],
      },
    });

    const graph = {
      get uiSmartScaleConnected() {
        return shown().scale;
      },
      get uiPressureConnected() {
        return shown().pressure;
      },
      get uiTemperatureConnected() {
        return shown().temperature;
      },
      get uiPreparationDeviceConnected() {
        return machine().connected;
      },
      get uiPreparationDeviceType() {
        return machine().type;
      },
      uiSmartScaleSupportsTaring: false,
      uiSmartScaleConnectedSupportsTwoWeights: false,
      uiCustomMetricsKeys: [],
      seriesState: signal({ custom: {} }),
      data: new Brew(),
      PREPARATION_DEVICE_TYPE_ENUM: PreparationDeviceType,
      closeMaximized: () => undefined,
      graphLabel: signal('Graph'),
      firstDripButton: signal<string | null>(null),
    };
    const brewComponent = {
      brewBrewingGraphEl: graph,
      graph: () => graph,
      brewBrewingPreparationDeviceEl: {
        get uiPreparationDeviceConnected() {
          return machine().connected;
        },
        get uiPreparationDeviceType() {
          return machine().type;
        },
      },
      choosenPreparation: { style_type: PREPARATION_STYLE_TYPE.ESPRESSO },
      brewRatio: ratio,
      timer: {
        status,
        showListeningButton: false,
        showBloomTimer: false,
        showDripTimer: false,
        ignoreScaleWeightButtonVisible: false,
      },
    } as unknown as BrewBrewingComponent;
    const brew = new Brew();
    spyOn(brew, 'getPreparation').and.returnValue({
      style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
    } as ReturnType<Brew['getPreparation']>);

    fixture = TestBed.createComponent(BrewFlowComponent);
    Object.assign(fixture.componentInstance, { brewComponent, brew });
    fixture.detectChanges();
  });

  function tileSizes(): number[] {
    const cols: (HTMLElement & { size: string })[] = Array.from(
      fixture.nativeElement.querySelectorAll('.information-container ion-col'),
    );
    return cols.map((col) => Number(col.size));
  }

  function footerNames(): string[] {
    const buttons: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('ion-footer ion-button'),
    );
    return buttons.map((button) => button.getAttribute('aria-label'));
  }

  it('shares the row between the tiles of the devices that connect', () => {
    expect(tileSizes()).toEqual([12]);

    shown.set({ scale: true, pressure: true, temperature: false });
    fixture.detectChanges();

    expect(tileSizes()).toEqual([3, 3, 3, 3]);
  });

  it('shows the ratio the scale or the machine changes while the timer stands', () => {
    shown.set({ scale: true, pressure: false, temperature: false });
    fixture.detectChanges();
    const ratioText = (): string =>
      (fixture.nativeElement as HTMLElement).querySelector('.smartScaleRatio')
        .textContent;
    expect(ratioText()).toBe('(1 / 2.00)');

    // A tare before the start sets the yield to 0 outside the flow's view.
    ratio.set('1 / ?');
    fixture.detectChanges();

    expect(ratioText()).toBe('(1 / ?)');
  });

  it('gives the Meticulous its own tiles', () => {
    machine.set({ connected: true, type: PreparationDeviceType.METICULOUS });
    fixture.detectChanges();

    expect(tileSizes().every((size) => size === 3)).toBeTrue();
  });

  it('shows the controls of the timer as it starts and pauses', () => {
    expect(footerNames()).toContain('A11Y.START_TIMER');

    status.set({ ...NEW_TIMER_STATUS, running: true, started: true });
    fixture.detectChanges();
    expect(footerNames()).toEqual(['A11Y.PAUSE_TIMER']);

    status.set({ ...NEW_TIMER_STATUS, started: true, hasTime: true });
    fixture.detectChanges();
    expect(footerNames()).toEqual(['A11Y.RESET_TIMER', 'A11Y.RESUME_TIMER']);
  });

  it('closes with the back button', () => {
    const modal = TestBed.inject(
      ModalController,
    ) as jasmine.SpyObj<ModalController>;
    backHandler();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      BrewFlowComponent.COMPONENT_ID,
    );
    expect(backButton.closed).toBeTrue();
  });

  it('starts the camera beside the graph and listens to its size', async () => {
    let resized: () => void = () => undefined;
    const camera = {
      start: jasmine.createSpy('start').and.resolveTo(),
      addListener: jasmine
        .createSpy('addListener')
        .and.callFake((_event: string, listener: () => void) => {
          resized = listener;
          return Promise.resolve({ remove: () => Promise.resolve() });
        }),
      stop: jasmine.createSpy('stop').and.resolveTo(),
    };
    const component = fixture.componentInstance;
    Object.assign(component, { camera });
    jasmine.clock().install();
    try {
      await component.toggleCamera();
      fixture.detectChanges();
      jasmine.clock().tick(1000);
    } finally {
      jasmine.clock().uninstall();
    }
    await new Promise((resolve) => setTimeout(resolve));

    expect(camera.start).toHaveBeenCalledWith(
      jasmine.objectContaining({ parent: 'cameraPreview' }),
    );
    expect(camera.addListener).toHaveBeenCalledWith(
      'screenResize',
      jasmine.any(Function),
    );
    expect(() => resized()).not.toThrow();
    expect(component.cameraVisible()).toBeTrue();
  });

  it('lets go of the back button when the view goes', () => {
    fixture.destroy();

    expect(backButton.closed).toBeTrue();
  });

  it('stops the camera and its resize listener when the view goes', async () => {
    const remove = jasmine.createSpy('remove').and.resolveTo();
    const stop = jasmine.createSpy('stop').and.resolveTo();
    const component = fixture.componentInstance;
    component.cameraVisible.set(true);
    Object.assign(component, { cameraResize: { remove }, camera: { stop } });

    component.ngOnDestroy();
    await new Promise((resolve) => setTimeout(resolve));

    expect(remove).toHaveBeenCalled();
    expect(stop).toHaveBeenCalled();
    expect(component.cameraVisible()).toBeFalse();
  });

  it('logs a camera that does not stop and hides its column', async () => {
    const stop = jasmine.createSpy('stop').and.rejectWith(new Error('busy'));
    const component = fixture.componentInstance;
    component.cameraVisible.set(true);
    Object.assign(component, { camera: { stop } });

    await component.toggleCamera();

    expect(error).toHaveBeenCalledWith(
      'Camera could not be stopped',
      jasmine.any(Error),
    );
    expect(component.cameraVisible()).toBeFalse();
  });
});
