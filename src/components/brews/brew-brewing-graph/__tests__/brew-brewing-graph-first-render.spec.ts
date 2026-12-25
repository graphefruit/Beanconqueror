import { ChangeDetectorRef, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIGraphStorage } from '../../../../services/uiGraphStorage.service';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { FakeScale } from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { NO_SUPPLIERS } from '../../../../test-utils/no-suppliers';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/** What the graph draws and shows of the devices of its brew, from the first render on. */
describe('BrewBrewingGraphComponent devices on the first render', () => {
  let hand: SessionByHand;

  function create(): BrewBrewingGraphComponent {
    const component = TestBed.runInInjectionContext(
      () => new BrewBrewingGraphComponent(),
    );
    return Object.assign(component, {
      session: () => hand.run,
      chart: () => hand.chart,
      machine: () => hand.machine,
    });
  }

  beforeEach(() => {
    const stubs = [
      Announcer,
      ChangeDetectorRef,
      ModalController,
      TranslateService,
      TextToSpeechService,
      UIAlert,
      UIBrewHelper,
      UIBrewStorage,
      UIFileHelper,
      UIGraphStorage,
      UIHelper,
      UILog,
      UIPreparationHelper,
      UIPreparationStorage,
      UISettingsStorage,
      UIToast,
    ].map((provide) => ({ provide, useValue: {} }));
    TestBed.configureTestingModule({
      providers: [
        ...stubs,
        { provide: Platform, useValue: { is: () => true } },
        { provide: ThemeService, useValue: { dark: signal(false) } },
        { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
        { provide: DeviceState, useFactory: () => hand.devices },
        { provide: CoffeeBluetoothDevicesService, useValue: {} },
      ],
    });
    hand = new SessionByHand();
  });

  afterEach(() => hand.run.dispose());

  it('hands the series of the connected scale to the graph before the start', async () => {
    hand.connect(new FakeScale());
    const component = create();
    const renderer = jasmine.createSpyObj('UplotRenderer', ['setAwaited']);
    Object.assign(component, { renderer });

    (component as unknown as { setUIParams(): void }).setUIParams();

    expect(renderer.setAwaited).toHaveBeenCalledOnceWith(
      new Set(['weight', 'flowPerSecond', 'realtimeFlow']),
    );
  });

  describe('a machine that connects after the graph was drawn', () => {
    let component: BrewBrewingGraphComponent;
    let redraw: jasmine.Spy;

    beforeEach(() => {
      component = create();
      redraw = spyOn(component, 'redrawGraph');
      TestBed.tick();
    });

    async function connectSanremo(): Promise<void> {
      // The Sanremo YOU answers its connection check after the graph is drawn.
      await Promise.resolve(true);
      hand.connectMachine({
        type: PreparationDeviceType.SANREMO_YOU,
        connected: true,
        driver: {},
      });
      TestBed.tick();
    }

    it('shows its tiles and chips and draws its series', async () => {
      const shown = computed(() => component.shownSources());
      expect(shown()).toEqual(NO_SUPPLIERS);
      expect(redraw).not.toHaveBeenCalled();

      await connectSanremo();

      expect(shown()).toEqual({
        ...NO_SUPPLIERS,
        pressure: 'machine',
        temperature: 'machine',
        water: 'machine',
      });
      expect(redraw).toHaveBeenCalledTimes(1);
    });

    it('draws anew when the machine goes, but not for the same machine again', async () => {
      await connectSanremo();
      await connectSanremo();
      expect(redraw).toHaveBeenCalledTimes(1);

      hand.connectMachine({
        type: PreparationDeviceType.SANREMO_YOU,
        connected: false,
      });
      TestBed.tick();

      expect(component.shownSources()).toEqual(NO_SUPPLIERS);
      expect(redraw).toHaveBeenCalledTimes(2);
    });

    it('keeps the graph of a running brew', async () => {
      hand.run.clock.start();

      await connectSanremo();

      expect(component.shownSources().pressure).toBe('machine');
      expect(redraw).not.toHaveBeenCalled();
    });

    it('hands the machine series to the graph before the start', async () => {
      await connectSanremo();
      const renderer = jasmine.createSpyObj('UplotRenderer', ['setAwaited']);
      Object.assign(component, { renderer });

      (component as unknown as { setUIParams(): void }).setUIParams();

      expect(renderer.setAwaited).toHaveBeenCalledOnceWith(
        new Set([
          'pressure',
          'temperature',
          'waterDispensed',
          'waterDispensedFlowSecond',
        ]),
      );
    });
  });
});
