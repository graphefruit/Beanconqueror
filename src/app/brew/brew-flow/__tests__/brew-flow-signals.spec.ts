import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';
import { EMPTY, Subscription } from 'rxjs';

import { Brew } from '../../../../classes/brew/brew';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import { BrewBrewingComponent } from '../../../../components/brews/brew-brewing/brew-brewing.component';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { BrewBarButtons } from '../../../../interfaces/brew/brew-bar';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewFlowComponent } from '../brew-flow.component';
import { LiveViewControls } from '../live-view-sheet.component';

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
  let buttons: ReturnType<typeof signal<BrewBarButtons>>;
  let ignored: ReturnType<typeof signal<boolean>>;
  let silence: ReturnType<typeof signal<string[]>>;
  let barPressed: jasmine.Spy;
  let change: jasmine.Spy;
  let create: jasmine.Spy;
  let toggleChartLines: jasmine.Spy;
  let updateZero: jasmine.Spy;
  let backButton: Subscription;
  let backHandler: () => void;
  let dismiss: jasmine.Spy;
  let error: jasmine.Spy;

  beforeEach(() => {
    shown = signal({ scale: false, pressure: false, temperature: false });
    machine = signal({ connected: false, type: PreparationDeviceType.NONE });
    buttons = signal<BrewBarButtons>({
      phase: 'before',
      side: [],
      main: 'start',
    });
    ignored = signal(false);
    silence = signal([]);
    barPressed = jasmine.createSpy('barPressed');
    change = jasmine.createSpy('change').and.resolveTo(true);
    toggleChartLines = jasmine.createSpy('toggleChartLines');
    updateZero = jasmine.createSpy('updateZero');
    create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ data: undefined, role: 'cancel' }),
    });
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
          useValue: { dismiss, create },
        },
        { provide: SettingsCommands, useValue: { change } },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: UIAlert, useValue: {} },
        {
          provide: UIHelper,
          useValue: {
            toFixedIfNecessary: (value: number, digits: number) =>
              +value.toFixed(digits),
            formatSeconds: () => '0:00',
          },
        },
        { provide: UISettingsStorage, useValue: settingsStorage },
        { provide: UILog, useValue: { error } },
        { provide: UIToast, useValue: {} },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: {
            getScale: () => ({ device_name: 'Bookoo Themis' }),
            getPressureDevice: () => ({
              device_name: 'Bookoo Pressure',
              updateZero,
            }),
            getTemperatureDevice: () => undefined,
          },
        },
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
      seriesState: signal({
        custom: {},
        weight: { visible: true, color: '#000', name: 'Weight' },
      }),
      deviceSilenceHints: silence,
      toggleChartLines,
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
      barButtons: buttons,
      barClock: () => '0:00',
      barIgnored: ignored,
      barPressed,
      preparationDeviceSection: () => undefined,
    } as unknown as BrewBrewingComponent;
    const brew = new Brew();
    spyOn(brew, 'getPreparation').and.returnValue({
      style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
    } as ReturnType<Brew['getPreparation']>);

    fixture = TestBed.createComponent(BrewFlowComponent);
    Object.assign(fixture.componentInstance, { brewComponent, brew });
    fixture.detectChanges();
  });

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (selector: string): string =>
    element()
      .querySelector(selector)
      ?.textContent?.replace(/\s+/g, ' ')
      .trim() ?? '';

  /** The names of the values in the measure row, in their order. */
  function values(): string[] {
    return Array.from(
      element().querySelectorAll<HTMLElement>('.measure [data-value]'),
    ).map((each) => each.dataset['value'] ?? '');
  }

  it('shows the values of the devices that connect in one measure row', () => {
    expect(values()).toEqual([]);

    shown.set({ scale: true, pressure: true, temperature: false });
    fixture.detectChanges();

    expect(values()).toEqual(['weight', 'flow', 'pressure']);
  });

  it('sets the pressure of a pressure sensor to zero on a tap or a key', () => {
    shown.set({ scale: true, pressure: true, temperature: false });
    fixture.detectChanges();
    expect(element().querySelectorAll('[role=button]').length).toBe(1);
    const pressure = element().querySelector<HTMLElement>(
      '.side [role=button]',
    );
    expect(pressure?.textContent).toContain('BREW_PRESSURE_FLOW');

    pressure?.click();
    const space = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
    pressure?.dispatchEvent(space);

    expect(updateZero).toHaveBeenCalledTimes(2);
    expect(space.defaultPrevented).toBeTrue();

    // Without a scale the pressure stands first.
    shown.set({ scale: false, pressure: true, temperature: false });
    fixture.detectChanges();
    element().querySelector<HTMLElement>('.first [role=button]')?.click();
    expect(updateZero).toHaveBeenCalledTimes(3);
  });

  it('names each smaller value above its number, so it is read first', () => {
    shown.set({ scale: true, pressure: true, temperature: false });
    fixture.detectChanges();

    const cells = Array.from(
      element().querySelectorAll<HTMLElement>('.side .cell'),
    );
    expect(cells.length).toBe(2);
    for (const cell of cells) {
      expect(cell.firstElementChild?.classList).toContain('label');
    }
  });

  it('keeps a space between each number and its unit', () => {
    shown.set({ scale: true, pressure: true, temperature: false });
    fixture.detectChanges();

    expect(text('.first .big')).toContain('– g');
    expect(text('.side .value')).toBe('– g/s');
  });

  it('writes the readings with one decimal', () => {
    shown.set({ scale: true, pressure: true, temperature: false });
    fixture.detectChanges();

    fixture.componentInstance.setActualScaleInformation({
      scaleWeight: 18.25,
      smoothedWeight: 1.64,
    });
    fixture.componentInstance.setActualPressureInformation({ pressure: 12.42 });

    expect(text('[data-value=weight]')).toBe('18.3');
    expect(text('[data-value=flow]')).toBe('1.6');
    expect(text('[data-value=pressure]')).toBe('12.4');
  });

  it('weighs with the Meticulous and shows its pressure', () => {
    machine.set({ connected: true, type: PreparationDeviceType.METICULOUS });
    fixture.detectChanges();

    expect(values()).toEqual(['weight', 'flow', 'pressure']);
  });

  it('names the devices before the start and says them with every value', () => {
    shown.set({ scale: true, pressure: true, temperature: false });
    fixture.detectChanges();

    expect(text('.sources')).toBe(
      'BREW_FLOW_WEIGHT: Bookoo Themis · BREW_PRESSURE_FLOW: Bookoo Pressure',
    );
    expect(text('.first .cell')).toContain('LIVE.FROM');

    buttons.set({ phase: 'running', side: [], main: 'finish' });
    fixture.detectChanges();
    expect(element().querySelector('.sources')).toBeNull();
  });

  // The graph says the fault once through the announcer; a second live region would say it twice.
  it('shows a device that stopped sending in the place of the sources', () => {
    shown.set({ scale: true, pressure: false, temperature: false });
    buttons.set({ phase: 'running', side: [], main: 'finish' });
    silence.set(['SCALE_SILENT']);
    fixture.detectChanges();

    expect(text('.sources.fault')).toBe('SCALE_SILENT');
    expect(
      element().querySelector('.sources.fault')?.getAttribute('role'),
    ).toBeNull();
  });

  it('waits for the scale in the place of the time', () => {
    shown.set({ scale: true, pressure: false, temperature: false });
    buttons.set({ phase: 'waiting', side: [], main: 'startNow' });
    fixture.detectChanges();

    expect(values()).toEqual(['weight', 'waiting', 'flow']);
    expect(text('[data-value=waiting]')).toBe('LIVE.WAITING');
  });

  it('waits for the machine in the place of the time', () => {
    shown.set({ scale: true, pressure: false, temperature: false });
    buttons.set({ phase: 'waiting', side: ['timer'], main: 'stopWaiting' });
    fixture.detectChanges();

    expect(values()).toEqual(['weight', 'waiting', 'flow']);
    expect(text('[data-value=waiting]')).toBe('LIVE.WAITING_MACHINE');
  });

  it('counts no time since the first drip while it waits, as that is of the last brew', async () => {
    const view = fixture.componentInstance;
    view.brew.coffee_first_drip_time = 6;
    Object.assign(view.brewComponent.brewBrewingGraphEl, {
      showMaximized: () => Promise.resolve(),
      resizeMaximized: () => undefined,
    });
    Object.assign(view, {
      brewFlowGraphEvent: EMPTY,
      brewPressureGraphEvent: EMPTY,
      brewTemperatureGraphEvent: EMPTY,
      brewTimerTickedEvent: EMPTY,
    });
    shown.set({ scale: true, pressure: false, temperature: false });
    buttons.set({ phase: 'waiting', side: ['timer'], main: 'stopWaiting' });
    await view.ionViewDidEnter();
    fixture.detectChanges();
    expect(values()).toEqual(['weight', 'waiting', 'flow']);

    buttons.set({ phase: 'running', side: [], main: 'finish' });
    fixture.detectChanges();
    expect(values()).toEqual(['weight', 'flow', 'dripTime']);
  });

  it('marks the weight while the scale weight is ignored', () => {
    shown.set({ scale: true, pressure: false, temperature: false });
    ignored.set(true);
    fixture.detectChanges();

    expect(element().querySelector('.first .ignored')).not.toBeNull();
    expect(text('.first .ignored .note')).toBe('LIVE.IGNORED');
  });

  it('hands the bar to the form and goes back to it after "Done"', () => {
    expect(element().querySelector('app-brew-bar')).not.toBeNull();
    const component = fixture.componentInstance as unknown as {
      barPressed(action: string): void;
    };

    component.barPressed('tare');
    expect(barPressed).toHaveBeenCalledOnceWith('tare');
    expect(dismiss).not.toHaveBeenCalled();

    component.barPressed('finish');
    expect(barPressed).toHaveBeenCalledWith('finish');
    expect(dismiss).toHaveBeenCalled();
  });

  it('opens the sheet "View" with the curves of the graph', async () => {
    const component = fixture.componentInstance as unknown as {
      openView(): Promise<void>;
      graphOnly(): boolean;
    };
    await component.openView();

    const [options] = create.calls.mostRecent().args as [
      { componentProps: { controls: LiveViewControls } },
    ];
    const { controls } = options.componentProps;
    expect(controls.curves()).toEqual([
      {
        key: 'weight',
        name: 'Weight',
        color: '#000',
        visible: true,
        custom: false,
      },
    ]);
    expect(controls.camera()).toBeUndefined();

    controls.toggleCurve('weight');
    expect(toggleChartLines).toHaveBeenCalledOnceWith('weight');

    controls.setGraphOnly(true);
    fixture.detectChanges();
    expect(component.graphOnly()).toBeTrue();
    expect(element().querySelector<HTMLElement>('.measure')?.hidden).toBeTrue();
    expect(change).toHaveBeenCalledOnceWith({
      maximize_hide_value_cards_on_maximize_screen: true,
    });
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
