import { EventEmitter } from '@angular/core';
import {
  fakeAsync,
  flush,
  TestBed,
  tick,
  waitForAsync,
} from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular/standalone';

import { TranslateModule } from '@ngx-translate/core';
import { EMPTY } from 'rxjs';

import { Brew } from '../../../../classes/brew/brew';
import {
  Grinder,
  GrinderChangeEvent,
} from '../../../../classes/devices/grinderBluetoothDevice';
import { Mill } from '../../../../classes/mill/mill';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { HapticService } from '../../../../services/hapticService/haptic.service';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIExcel } from '../../../../services/uiExcel';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIMillStorage } from '../../../../services/uiMillStorage';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { UIWaterStorage } from '../../../../services/uiWaterStorage';
import { createMockUISettingsStorage } from '../../../../test-utils';
import { BrewBrewingComponent } from '../brew-brewing.component';

const MILL_UUID = 'motto-mill';

/** Minimal stand-in for a connected bluetooth grinder */
class FakeGrinder {
  public grinderChange = new EventEmitter<GrinderChangeEvent>();
  public grinder: Grinder = { burr_gap: 0, rpm_speed: 0, feedspeed: 0 };
  public hasData = false;

  public getGrinder(): Grinder {
    return { ...this.grinder };
  }

  public hasGrinderData(): boolean {
    return this.hasData;
  }

  /** Simulates the grinder broadcasting new values (e.g. dial turned) */
  public broadcast(values: Partial<Grinder>): void {
    this.grinder = { ...this.grinder, ...values };
    this.hasData = true;
    this.grinderChange.emit({ ...this.grinder, date: new Date() });
  }
}

/**
 * Tests the sync between the brew (grind size / mill speed) and a connected
 * bluetooth grinder. The template is never rendered; the sync logic is driven
 * through the component's public hooks and the private sync entry points.
 */
describe('BrewBrewingComponent grinder sync', () => {
  let component: BrewBrewingComponent;
  let sync: any; // access to private sync methods
  let settings: Settings;
  let grinder: FakeGrinder;
  let bleManager: jasmine.SpyObj<CoffeeBluetoothDevicesService>;
  let timerRunning: boolean;

  beforeEach(waitForAsync(() => {
    settings = new Settings();
    settings.manage_parameters.grind_size = true;
    settings.manage_parameters.mill_speed = true;
    settings.grinder_brew_sync_active = true;
    settings.grinder_mill = MILL_UUID;

    const mockUISettingsStorage = createMockUISettingsStorage();
    mockUISettingsStorage.getSettings.and.returnValue(settings);

    grinder = new FakeGrinder();
    bleManager = jasmine.createSpyObj('CoffeeBluetoothDevicesService', [
      'attachOnEvent',
      'getGrinderDevice',
      'setGrinderLiveSettings',
    ]);
    bleManager.attachOnEvent.and.returnValue(EMPTY);
    bleManager.getGrinderDevice.and.callFake(() => grinder as any);
    bleManager.setGrinderLiveSettings.and.resolveTo(true);

    const uiHelper = jasmine.createSpyObj('UIHelper', [
      'toFixedIfNecessary',
      'cloneData',
    ]);
    uiHelper.toFixedIfNecessary.and.callFake((value: number, dp: number) =>
      Number(value.toFixed(dp)),
    );

    const spyObj = (name: string, methods: string[] = ['noop']) =>
      jasmine.createSpyObj(name, methods);

    // Only the sync logic is under test - render nothing.
    TestBed.overrideComponent(BrewBrewingComponent, {
      set: { template: '', imports: [] },
    });

    TestBed.configureTestingModule({
      imports: [BrewBrewingComponent, TranslateModule.forRoot()],
      providers: [
        { provide: UISettingsStorage, useValue: mockUISettingsStorage },
        { provide: CoffeeBluetoothDevicesService, useValue: bleManager },
        { provide: UIHelper, useValue: uiHelper },
        { provide: UILog, useValue: spyObj('UILog', ['log', 'error']) },
        { provide: UIBrewHelper, useValue: spyObj('UIBrewHelper') },
        { provide: UIBrewStorage, useValue: spyObj('UIBrewStorage') },
        { provide: UIMillStorage, useValue: spyObj('UIMillStorage') },
        { provide: UIBeanStorage, useValue: spyObj('UIBeanStorage') },
        { provide: UIWaterStorage, useValue: spyObj('UIWaterStorage') },
        {
          provide: UIPreparationStorage,
          useValue: spyObj('UIPreparationStorage'),
        },
        { provide: UIAnalytics, useValue: spyObj('UIAnalytics') },
        { provide: UIExcel, useValue: spyObj('UIExcel') },
        { provide: UIFileHelper, useValue: spyObj('UIFileHelper') },
        { provide: UIAlert, useValue: spyObj('UIAlert') },
        {
          provide: UIPreparationHelper,
          useValue: spyObj('UIPreparationHelper'),
        },
        { provide: UIToast, useValue: spyObj('UIToast') },
        { provide: EventQueueService, useValue: spyObj('EventQueueService') },
        {
          provide: HapticService,
          useValue: spyObj('HapticService', ['vibrate']),
        },
        {
          provide: TextToSpeechService,
          useValue: spyObj('TextToSpeechService'),
        },
        { provide: ModalController, useValue: spyObj('ModalController') },
        { provide: Platform, useValue: spyObj('Platform', ['is']) },
      ],
    }).compileComponents();
  }));

  beforeEach(() => {
    // ngAfterViewInit loads the last brew from storage and needs @ViewChild refs.
    spyOn(BrewBrewingComponent.prototype, 'ngAfterViewInit').and.stub();
    spyOn(BrewBrewingComponent.prototype, 'ngOnInit').and.stub();

    const fixture = TestBed.createComponent(BrewBrewingComponent);
    component = fixture.componentInstance;
    sync = component as any;

    const preparation = new Preparation();
    preparation.use_custom_parameters = false;
    const mill = new Mill();
    mill.config.uuid = MILL_UUID;

    component.data = new Brew();
    component.data.mill = MILL_UUID;
    component.settings = settings;
    component.choosenPreparation = preparation;
    component.choosenMill = mill;
    component.isEdit = false;

    timerRunning = false;
    component.timer = { isTimerRunning: () => timerRunning } as any;
    component.brewBrewingGraphEl = jasmine.createSpyObj('BrewBrewingGraph', {
      timerStarted: undefined,
      timerReset: Promise.resolve(),
    });

    spyOn(component, 'checkChanges').and.stub();
  });

  afterEach(() => {
    sync.deattachToGrinderChanges();
  });

  /** Brew screen is ready and the grinder subscription is attached */
  function attach(): void {
    sync.attachToGrinderChanges();
    tick(0);
  }

  /** User types into grind size / mill speed and the debounce elapses */
  function edit(values: { grind_size?: string; mill_speed?: number }): void {
    Object.assign(component.data, values);
    component.grinderSyncBrewValueChanged();
    tick(500);
  }

  describe('brew -> grinder', () => {
    it('writes the brew values to the grinder when the sync starts', fakeAsync(() => {
      component.data.grind_size = '250';
      component.data.mill_speed = 1200;

      attach();

      expect(bleManager.setGrinderLiveSettings).toHaveBeenCalledOnceWith({
        burr_gap: 250,
        rpm_speed: 1200,
      });
    }));

    it('debounces edits and only writes the latest value', fakeAsync(() => {
      attach();
      bleManager.setGrinderLiveSettings.calls.reset();

      component.data.grind_size = '2';
      component.grinderSyncBrewValueChanged();
      tick(200);
      component.data.grind_size = '23';
      component.grinderSyncBrewValueChanged();
      tick(200);
      component.data.grind_size = '230';
      component.grinderSyncBrewValueChanged();
      tick(499);
      expect(bleManager.setGrinderLiveSettings).not.toHaveBeenCalled();

      tick(1);
      expect(bleManager.setGrinderLiveSettings).toHaveBeenCalledOnceWith({
        burr_gap: 230,
      });
    }));

    it('accepts a comma as decimal separator', fakeAsync(() => {
      attach();
      edit({ grind_size: '250,5' });

      expect(bleManager.setGrinderLiveSettings).toHaveBeenCalledWith({
        burr_gap: 250.5,
      });
    }));

    it('does not write a non numeric grind size', fakeAsync(() => {
      attach();
      edit({ grind_size: '12 clicks', mill_speed: 900 });

      expect(bleManager.setGrinderLiveSettings).toHaveBeenCalledOnceWith({
        rpm_speed: 900,
      });
    }));

    it('only writes values that differ from the grinder', fakeAsync(() => {
      grinder.broadcast({ burr_gap: 250, rpm_speed: 1200 });
      component.data.grind_size = '250';
      component.data.mill_speed = 1000;

      attach();

      expect(bleManager.setGrinderLiveSettings).toHaveBeenCalledOnceWith({
        rpm_speed: 1000,
      });
    }));

    it('does not write the rpm when the mill speed field is hidden', fakeAsync(() => {
      settings.manage_parameters.mill_speed = false;
      component.data.grind_size = '250';
      component.data.mill_speed = 1200;

      attach();

      expect(bleManager.setGrinderLiveSettings).toHaveBeenCalledOnceWith({
        burr_gap: 250,
      });
    }));

    it('does not write the rpm when the mill has no adjustable speed', fakeAsync(() => {
      component.choosenMill.has_adjustable_speed = false;
      component.data.grind_size = '250';
      component.data.mill_speed = 1200;

      attach();

      expect(bleManager.setGrinderLiveSettings).toHaveBeenCalledOnceWith({
        burr_gap: 250,
      });
    }));
  });

  describe('grinder -> brew', () => {
    it('fills empty brew fields from the grinder when the sync starts', fakeAsync(() => {
      grinder.broadcast({ burr_gap: 240, rpm_speed: 1100 });

      attach();

      expect(component.data.grind_size).toBe('240');
      expect(component.data.mill_speed).toBe(1100);
      // Nothing left to write, the brew already matches the grinder
      expect(bleManager.setGrinderLiveSettings).not.toHaveBeenCalled();
    }));

    it('keeps existing brew values on start and writes them to the grinder', fakeAsync(() => {
      grinder.broadcast({ burr_gap: 240, rpm_speed: 1100 });
      component.data.grind_size = '260';
      component.data.mill_speed = 1300;

      attach();

      expect(component.data.grind_size).toBe('260');
      expect(component.data.mill_speed).toBe(1300);
      expect(bleManager.setGrinderLiveSettings).toHaveBeenCalledOnceWith({
        burr_gap: 260,
        rpm_speed: 1300,
      });
    }));

    it('takes over values changed on the grinder', fakeAsync(() => {
      grinder.broadcast({ burr_gap: 250, rpm_speed: 1200 });
      component.data.grind_size = '250';
      component.data.mill_speed = 1200;
      attach();

      grinder.broadcast({ burr_gap: 255.123 });

      expect(component.data.grind_size).toBe('255.12');
      expect(component.data.mill_speed).toBe(1200);

      grinder.broadcast({ rpm_speed: 1400 });
      expect(component.data.mill_speed).toBe(1400);
    }));

    it('ignores periodic broadcasts that did not change', fakeAsync(() => {
      grinder.broadcast({ burr_gap: 250 });
      component.data.grind_size = '250';
      attach();

      // User clears the field and waits; the grinder keeps broadcasting the same value
      edit({ grind_size: '' });
      tick(2000);
      grinder.broadcast({ burr_gap: 250 });

      expect(component.data.grind_size).toBe('');
    }));

    it('does not overwrite the user input while they are editing', fakeAsync(() => {
      grinder.broadcast({ burr_gap: 250 });
      component.data.grind_size = '250';
      attach();

      component.data.grind_size = '26';
      component.grinderSyncBrewValueChanged();
      tick(100);
      grinder.broadcast({ burr_gap: 251 });

      expect(component.data.grind_size).toBe('26');
      flush();
    }));
  });

  describe('when the sync is not active', () => {
    function expectNoSync(): void {
      grinder.broadcast({ burr_gap: 240 });
      attach();
      edit({ grind_size: '300' });
      grinder.broadcast({ burr_gap: 245 });

      expect(bleManager.setGrinderLiveSettings).not.toHaveBeenCalled();
      expect(component.data.grind_size).toBe('300');
    }

    it('does nothing when the setting is off', fakeAsync(() => {
      settings.grinder_brew_sync_active = false;
      expectNoSync();
    }));

    it('does nothing when another mill is selected', fakeAsync(() => {
      component.data.mill = 'other-mill';
      expectNoSync();
    }));

    it('does nothing when no mill is linked', fakeAsync(() => {
      settings.grinder_mill = '';
      expectNoSync();
    }));

    it('does nothing when editing an existing brew', fakeAsync(() => {
      component.isEdit = true;
      expectNoSync();
    }));

    it('does nothing when no grinder is connected', fakeAsync(() => {
      bleManager.getGrinderDevice.and.returnValue(null);
      attach();
      edit({ grind_size: '300' });

      expect(bleManager.setGrinderLiveSettings).not.toHaveBeenCalled();
    }));
  });

  describe('brew start', () => {
    it('stops syncing in both directions once the timer started', fakeAsync(() => {
      grinder.broadcast({ burr_gap: 250 });
      component.data.grind_size = '250';
      attach();

      void component.timerStarted({});
      timerRunning = true;

      edit({ grind_size: '300' });
      grinder.broadcast({ burr_gap: 260 });

      expect(bleManager.setGrinderLiveSettings).not.toHaveBeenCalled();
      expect(component.data.grind_size).toBe('300');
    }));

    it('cancels a pending write when the timer starts', fakeAsync(() => {
      attach();

      component.data.grind_size = '300';
      component.grinderSyncBrewValueChanged();
      tick(100);
      void component.timerStarted({});
      tick(1000);

      expect(bleManager.setGrinderLiveSettings).not.toHaveBeenCalled();
    }));

    it('resumes syncing after the timer was reset', fakeAsync(() => {
      attach();
      void component.timerStarted({});
      timerRunning = true;
      component.data.grind_size = '300';

      timerRunning = false;
      void component.timerReset({});
      tick(0);

      expect(bleManager.setGrinderLiveSettings).toHaveBeenCalledOnceWith({
        burr_gap: 300,
      });
    }));
  });

  describe('mill selection', () => {
    it('starts syncing when the linked mill gets selected', fakeAsync(() => {
      const mill = component.choosenMill;
      component.data.mill = '';
      attach();
      component.data.grind_size = '270';

      component.data.mill = MILL_UUID;
      spyOn(component.data, 'getMill').and.returnValue(mill);
      component.setChoosenMill();
      tick(0);

      expect(bleManager.setGrinderLiveSettings).toHaveBeenCalledOnceWith({
        burr_gap: 270,
      });
    }));
  });
});
