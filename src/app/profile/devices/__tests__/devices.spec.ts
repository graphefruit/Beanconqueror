import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';

import { AlertController, NavController } from '@ionic/angular';

import { BluetoothTypes } from '../../../../classes/devices';
import { Logger } from '../../../../classes/devices/common/logger';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { StorageClass } from '../../../../classes/storageClass';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { IKnownBluetoothDevice } from '../../../../interfaces/settings/iKnownBluetoothDevice';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIHelper } from '../../../../services/uiHelper';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIToast } from '../../../../services/uiToast';
import {
  FakePressure,
  FakeRefractometer,
  FakeScale,
} from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { setupValues } from '../../../../stores/settings/scale-role-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import {
  nameOf,
  SectionHarness,
} from '../../../../test-utils/settings-section-harness';
import { routes as homeRoutes } from '../../../home/home.routes';
import { ScrollLock } from '../../../settings/group/scroll-lock';
import { ProfilePane } from '../../profile-pane';
import { DevicePageComponent } from '../device-page.component';
import { DevicesOverviewComponent } from '../devices-overview.component';
import { KnownDevicesAllComponent } from '../known-devices-all.component';
import { LiveGraphSettingsComponent } from '../live-graph-settings.component';
import { PressureDeviceComponent } from '../pressure-device.component';
import { RefractometerDeviceComponent } from '../refractometer-device.component';
import { ScaleDeviceComponent } from '../scale-device.component';
import { ScaleSetupComponent } from '../scale-setup.component';
import { TemperatureDeviceComponent } from '../temperature-device.component';

function method(
  name: string,
  type: PreparationDeviceType,
): Partial<IPreparation> {
  return {
    name,
    finished: false,
    config: { uuid: `uuid-${name}`, unix_timestamp: 0 },
    connectedPreparationDevice: {
      type,
      url: '',
      bluetoothId: '',
      bluetoothName: '',
      customParams: {},
    },
  };
}

function known(fields: Partial<IKnownBluetoothDevice>): IKnownBluetoothDevice {
  return {
    kind: BluetoothTypes.SCALE,
    type: 'DECENT',
    id: 'S1',
    name: 'Decent Scale',
    label: '',
    last_connected: 1_764_000_000,
    platform: '',
    ...fields,
  };
}

describe('devices group', () => {
  let harness: SectionHarness<unknown>;
  let preparations: ReturnType<typeof signal<Partial<IPreparation>[]>>;
  let connectDevice: jasmine.Spy;
  let confirm: jasmine.Spy;
  let undo: jasmine.Spy;
  let infoToast: jasmine.Spy;
  let announceUndone: jasmine.Spy;
  let announce: jasmine.Spy;
  let openExternalWebpage: jasmine.Spy;

  async function show<T>(
    component: new (...args: never[]) => T,
    settings: Record<string, unknown> = {},
    options: {
      platforms?: string[];
      page?: string;
      pane?: boolean;
      language?: 'en' | 'de';
      inputs?: Record<string, unknown>;
    } = {},
  ): Promise<HTMLElement> {
    preparations = signal([]);
    connectDevice = jasmine.createSpy('connectDevice').and.resolveTo();
    confirm = jasmine.createSpy('confirm').and.resolveTo('YES');
    undo = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    infoToast = jasmine.createSpy('showInfoToast').and.resolveTo();
    announceUndone = jasmine.createSpy('announceUndone');
    announce = jasmine.createSpy('announce').and.returnValue(true);
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    harness = new SectionHarness<unknown>(component, [
      { provide: UIHelper, useValue: { openExternalWebpage } },
      provideRouter([]),
      { provide: PreparationStore, useValue: { entries: preparations } },
      { provide: UIPreparationHelper, useValue: { connectDevice } },
      {
        provide: UIToast,
        useValue: {
          showUndoToast: undo,
          showInfoToast: infoToast,
          announceUndone,
        },
      },
      { provide: Announcer, useValue: { announce } },
      { provide: NavController, useValue: {} },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { data: { page: options.page ?? 'waage' } } },
      },
      // Beside the hub on a wide tablet, the profile page provides the pane.
      ...(options.pane ? [ProfilePane] : []),
    ]);
    harness.platforms = options.platforms ?? [];
    harness.configure();
    TestBed.overrideProvider(UIAlert, {
      useValue: {
        showMessage: harness.showMessage,
        showConfirm: harness.showConfirm,
        showConfirmWithYesNoTranslation: confirm,
      },
    });
    harness.given(settings);
    harness.inputs = options.inputs ?? {};
    return harness.render(options.language);
  }

  function items(): HTMLElement[] {
    return [...harness.element.querySelectorAll<HTMLElement>('ion-item')];
  }

  function item(text: string): HTMLElement {
    const found = items().find((each) => nameOf(each).includes(text));
    expect(found).withContext(text).toBeDefined();
    return found;
  }

  function toggles(): HTMLElement[] {
    return [...harness.element.querySelectorAll<HTMLElement>('ion-toggle')];
  }

  function toggle(text: string): HTMLElement {
    const found = toggles().find((each) => nameOf(each).includes(text));
    expect(found).withContext(text).toBeDefined();
    return found;
  }

  async function switchTo(text: string, checked: boolean): Promise<void> {
    toggle(text).dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked } }),
    );
    await harness.fixture.whenStable();
    await harness.settle();
  }

  function headings(): string[] {
    return [...harness.element.querySelectorAll('h2, h3')].map((each) =>
      each.textContent.trim(),
    );
  }

  describe('overview', () => {
    it('lists each kind with its state as text, a dot when connected and a ring when saved', async () => {
      await show(DevicesOverviewComponent, {
        scale_id: 'S1',
        pressure_id: 'P1',
        pressure_type: 'POPSICLE',
        known_bluetooth_devices: [known({})],
      });
      TestBed.inject(DeviceState).setScale(new FakeScale('S1'));
      await harness.settle();

      expect(nameOf(item('Scale'))).toContain('Decent Scale connected');
      expect(
        item('Scale').querySelector('.state-dot.connected'),
      ).not.toBeNull();
      expect(nameOf(item('Pressure sensor'))).toContain(
        'POPSICLE saved, not connected',
      );
      const ring = item('Pressure sensor').querySelector('.state-dot');
      expect(ring.classList).not.toContain('connected');
      expect(ring.getAttribute('aria-hidden')).toBe('true');
      expect(nameOf(item('Thermometer'))).toContain('Not set up');
      expect(item('Thermometer').querySelector('.state-dot')).toBeNull();
      expect(nameOf(item('Known devices'))).toContain(
        '2 saved · up to 10 per kind',
      );
      expect(headings()).toEqual([
        'Bluetooth devices',
        'Machines',
        'For all devices',
      ]);
    });

    it('names the connected one of two scales and says that there are two', async () => {
      await show(DevicesOverviewComponent, {
        scale_id: 'S1',
        known_bluetooth_devices: [
          known({}),
          known({ id: 'S2', type: 'LUNAR', name: 'LUNAR-2' }),
        ],
        scale_setups: [
          { id: 'S1', role: 'all' },
          { id: 'S2', role: 'espresso' },
        ],
      });
      expect(nameOf(item('Scale'))).toContain(
        'Decent Scale saved, not connected',
      );
      expect(nameOf(item('Scale'))).toContain('2 scales');

      TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
      await harness.settle();

      expect(nameOf(item('Scale')).replace(/\s+/g, ' ')).toContain(
        'LUNAR-2 connected 2 scales',
      );
      expect(
        item('Scale').querySelector('.state-dot.connected'),
      ).not.toBeNull();
    });

    it('links each kind to its page in the devices group', async () => {
      await show(DevicesOverviewComponent);
      const navigate = spyOn(
        TestBed.inject(Router),
        'navigateByUrl',
      ).and.resolveTo(true);

      for (const text of [
        'Scale',
        'Pressure sensor',
        'Thermometer',
        'Refractometer',
        'Known devices',
        'Live graph',
      ]) {
        item(text).click();
      }

      expect(navigate.calls.allArgs().map(([url]) => url.toString())).toEqual([
        '/home/profile/settings/geraete/waage',
        '/home/profile/settings/geraete/drucksensor',
        '/home/profile/settings/geraete/thermometer',
        '/home/profile/settings/geraete/refraktometer',
        '/home/profile/settings/geraete/bekannte-geraete',
        '/home/profile/settings/geraete/live-graph',
      ]);
    });

    it('lists the machines of the methods and opens their connection on the method', async () => {
      await show(DevicesOverviewComponent);
      preparations.set([
        method('Espresso', PreparationDeviceType.MOVE2),
        method('Sanremo', PreparationDeviceType.SANREMO_YOU),
      ]);
      await harness.settle();

      expect(nameOf(item('Move 2'))).toContain('Bluetooth · on “Espresso”');
      expect(nameOf(item('Sanremo YOU'))).toContain('Wi-Fi · on “Sanremo”');
      // The picture of the method, not a cup for every machine.
      expect(
        item('Move 2').querySelector('app-thumb ion-icon').getAttribute('name'),
      ).toBe('beanconqueror-preparation-custom');

      item('Move 2').click();
      await harness.settle();

      expect(connectDevice).toHaveBeenCalledOnceWith(preparations()[0]);
    });

    it('says when no machine is connected, with the note on connecting in the same card', async () => {
      await show(DevicesOverviewComponent);

      const empty = item('No machine connected');
      expect(empty.parentElement).toBe(
        item('connected on its preparation').parentElement,
      );
    });

    it('marks the rows that open a page with their kind and a chevron', async () => {
      await show(DevicesOverviewComponent);

      const icon = (text: string) =>
        item(text)
          .querySelector('.bq-iconcircle ion-icon')
          .getAttribute('name');
      expect(
        ['Scale', 'Pressure sensor', 'Thermometer', 'Refractometer'].map(icon),
      ).toEqual([
        'beanconqueror-scale-outline',
        'beanconqueror-pressure',
        'thermometer-outline',
        'beanconqueror-refractometer-outline',
      ]);
      for (const text of ['Scale', 'Known devices', 'Live graph']) {
        expect(item(text).getAttribute('detail'))
          .withContext(text)
          .toBe('true');
      }
    });

    it('switches the one Bluetooth log for all devices', async () => {
      await show(DevicesOverviewComponent);
      const enable = spyOn(Logger, 'enableLog');
      expect(
        toggles()
          .filter((each) => nameOf(each).includes('log'))
          .map(nameOf),
      ).toEqual(['Bluetooth log file active']);

      await switchTo('Bluetooth log file active', true);

      expect(harness.stored().bluetooth_log).toBeTrue();
      expect(enable).toHaveBeenCalledTimes(1);
    });

    it('switches the connection messages for all devices', async () => {
      await show(DevicesOverviewComponent);

      await switchTo('Connection messages', false);

      expect(harness.stored().bluetooth_devices_show_connection_messages).toBe(
        false,
      );
    });
  });

  describe('scale', () => {
    /** Connecting and switching are pills below the card, as on the page of one of two scales. */
    function actions(): string[] {
      return [
        ...harness.element.querySelectorAll<HTMLElement>(
          'app-device-connection .device-buttons ion-button.bq-secondary',
        ),
      ].map((each) => nameOf(each).trim());
    }

    /** The rows of the scales set up, each opening the page of its scale. */
    function scaleRows(): HTMLElement[] {
      return [
        ...harness.element.querySelectorAll<HTMLElement>(
          'ion-item[data-pane-page^="waage-"]',
        ),
      ];
    }

    /** Ionic hands the name of a row on to the control in its shadow root. */
    function rowName(row: HTMLElement): string | null | undefined {
      return row.shadowRoot
        ?.querySelector('a, button')
        ?.getAttribute('aria-label');
    }

    /** The text below the row of the control `id`. */
    function textBelow(id: string): string | undefined {
      return harness.element
        .querySelector(`[id="${id}"]`)
        ?.closest('ion-item')
        ?.nextElementSibling?.textContent.trim();
    }

    const MODE_HINT =
      'V3 uses the official Acaia Open Protocol and is recommended for all Acaia scales. Only switch to an older mode if your scale has connection issues.';

    it('shows the Acaia connection mode on Android without scales and hides the heartbeat in the open protocol mode', async () => {
      await show(
        ScaleDeviceComponent,
        { bluetooth_scale_acaia_connection_mode: 'V3' },
        { platforms: ['android'] },
      );

      expect(nameOf(item('Troubleshooting & expert'))).toContain(
        '4 rarely used',
      );
      expect(textBelow('scale.acaiaConnectionMode')).toBe(MODE_HINT);
      expect(
        harness.element.querySelector('[id="scale.acaiaHeartbeat"]'),
      ).toBeNull();
    });

    it('shows the heartbeat timer on Android without scales in legacy mode', async () => {
      await show(
        ScaleDeviceComponent,
        { bluetooth_scale_acaia_connection_mode: 'V1' },
        { platforms: ['android'] },
      );

      expect(nameOf(item('Troubleshooting & expert'))).toContain(
        '5 rarely used',
      );
      expect(
        harness.element.querySelector('[id="scale.acaiaHeartbeat"]'),
      ).not.toBeNull();
    });

    it('lists one saved scale as the one for everything, with the offer of a second one below it', async () => {
      await show(ScaleDeviceComponent, {
        scale_id: 'S1',
        known_bluetooth_devices: [known({})],
      });

      expect(harness.element.querySelector('app-device-connection')).toBeNull();
      const rows = scaleRows();
      expect(
        rows.map((row) => row.textContent.replace(/\s+/g, ' ').trim()),
      ).toEqual(['Decent Scale for everything · not connected']);
      // The separator sticks to the state, whose words may still wrap: a
      // state kept in one line would run out of the row at 200 %.
      expect(rows[0].querySelector('.bq-state')?.textContent).toBe(
        'for everything · not connected',
      );
      expect(rowName(rows[0])).toBe(
        'Decent Scale, for everything, not connected',
      );
      const add = item('Add a second scale');
      expect(add.closest('ion-list')).toBe(rows[0].closest('ion-list'));
      // Its values are on its own page, as with two scales.
      for (const id of ['stayConnected', 'commandDelay', 'acaiaHeartbeat']) {
        expect(harness.element.querySelector(`[id="scale.${id}"]`))
          .withContext(id)
          .toBeNull();
      }
      expect(nameOf(item('Troubleshooting & expert'))).toContain(
        '2 rarely used',
      );

      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
        true,
      );
      rows[0].click();
      expect(navigate.calls.mostRecent().args[0]).toEqual([
        '/home/profile/settings/geraete/waage-1',
      ]);
    });

    it('names the one scale connected in its row', async () => {
      await show(ScaleDeviceComponent, { scale_id: 'S1' });
      TestBed.inject(DeviceState).setScale(new FakeScale('S1'));
      await harness.settle();

      expect(rowName(scaleRows()[0])).toBe('S1, for everything, connected');
    });

    describe('the page of the one scale', () => {
      const one = { scale_id: 'S1', known_bluetooth_devices: [known({})] };

      async function showOne(extra: object = {}, platforms: string[] = []) {
        await show(
          ScaleSetupComponent,
          { ...one, ...extra },
          { inputs: { index: 0 }, platforms },
        );
      }

      function pills(): string[] {
        return [
          ...harness.element.querySelectorAll<HTMLElement>(
            '.device-buttons ion-button.bq-secondary',
          ),
        ].map((each) => each.textContent.trim());
      }

      it('says when it last connected, not once connected, and shows its role "Everything" without a choice', async () => {
        await showOne({
          date_format: 'YYYY-MM-DD',
          known_bluetooth_devices: [
            known({
              last_connected: new Date(2025, 10, 24, 12).getTime() / 1000,
            }),
          ],
        });
        const state = () =>
          nameOf(item('Decent Scale')).replace(/\s+/g, ' ').trim();

        expect(state()).toBe(
          'Decent Scale saved, not connected last connected on 2025-11-24',
        );
        expect(pills()).toEqual(['Connect', 'Switch device']);
        // Alone, connecting it disconnects nothing else.
        expect(harness.element.querySelector('.connect-note')).toBeNull();
        expect(
          harness.element
            .querySelector('[id="scale.setup.connect"]')
            .shadowRoot.querySelector('button')
            .hasAttribute('aria-description'),
        ).toBeFalse();
        // Its role shows as in the concept, as a value: there is nothing to choose.
        const role = item('Use for');
        expect(role.textContent.replace(/\s+/g, ' ').trim()).toBe(
          'Use for Everything',
        );
        expect(role.hasAttribute('button')).toBeFalse();
        expect(role.getAttribute('aria-haspopup')).toBeNull();

        TestBed.inject(DeviceState).setScale(new FakeScale('S1'));
        await harness.settle();

        expect(state()).toBe('Decent Scale connected');
      });

      it('disconnects it and keeps it saved; forgetting is its own row', async () => {
        await showOne();
        TestBed.inject(DeviceState).setScale(new FakeScale('S1'));
        await harness.settle();

        expect(pills()).toEqual(['Disconnect', 'Switch device']);
        [...harness.element.querySelectorAll<HTMLElement>('ion-button')]
          .find((each) => each.textContent.includes('Disconnect'))
          .click();
        await harness.settle();

        expect(harness.bluetooth.leaveScale.calls.allArgs()).toContain(['S1']);
        expect(harness.stored().scale_id).toBe('S1');
        expect(harness.stored().scale_setups).toBeUndefined();
        expect(item('Forget Decent Scale')).toBeDefined();
      });

      it('renames the scale in use that older versions did not list, by its type', async () => {
        await showOne({ scale_type: 'LUNAR', known_bluetooth_devices: [] });
        const create = spyOn(
          TestBed.inject(AlertController),
          'create',
        ).and.resolveTo({
          present: () => Promise.resolve(),
          onDidDismiss: () =>
            Promise.resolve({
              role: 'confirm',
              data: { values: { label: ' Pearl ' } },
            }),
        } as unknown as HTMLIonAlertElement);

        item('Rename').click();
        await harness.settle();
        await harness.fixture.whenStable();

        expect(create.calls.mostRecent().args[0].message).toContain('LUNAR');
        expect(harness.stored().known_bluetooth_devices).toEqual([
          jasmine.objectContaining({
            kind: BluetoothTypes.SCALE,
            id: 'S1',
            type: 'LUNAR',
            label: 'Pearl',
          }),
        ]);
      });

      it('keeps its values in the global settings, as before two scales', async () => {
        await showOne({ known_bluetooth_devices: [known({ type: 'LUNAR' })] }, [
          'ios',
        ]);

        toggle('Keep scale connected').dispatchEvent(
          new CustomEvent('ionChange', { detail: { checked: true } }),
        );
        await harness.settle();

        expect(harness.stored().bluetooth_scale_stay_connected).toBeTrue();
        expect(harness.stored().scale_setups).toBeUndefined();
        // An Acaia in the open protocol mode shows the connection mode, without the legacy heartbeat timer.
        for (const id of ['commandDelay', 'acaiaConnectionMode']) {
          expect(harness.element.querySelector(`[id="scale.setup.${id}"]`))
            .withContext(id)
            .not.toBeNull();
        }
        expect(
          harness.element.querySelector('[id="scale.setup.acaiaHeartbeat"]'),
        ).toBeNull();
      });
    });

    describe('two scales', () => {
      const added = { id: 'S2', type: 'LUNAR', title: 'LUNAR-2' };
      const two = {
        scale_id: 'S1',
        known_bluetooth_devices: [
          known({}),
          known({ id: 'S2', type: 'LUNAR', name: 'LUNAR-2' }),
        ],
        scale_setups: [
          { id: 'S1', role: 'all' },
          { id: 'S2', role: 'filter' },
        ],
      };

      function dismissWith(...answers: unknown[]) {
        harness.modal.onWillDismiss.and.returnValues(
          ...answers.map((answer) => Promise.resolve(answer)),
        );
      }

      it('adds a second scale: the search, then "Use for" with everything taken, and stores its role', async () => {
        await show(ScaleDeviceComponent, {
          scale_id: 'S1',
          known_bluetooth_devices: two.known_bluetooth_devices,
        });
        dismissWith({ data: { added } }, { data: 'filter', role: 'choose' });

        item('Add a second scale').click();
        await harness.settle();
        await harness.fixture.whenStable();

        const [chooser, sheet] = harness.modalCtrl.create.calls
          .allArgs()
          .map((args) => args[0] as { componentProps: object });
        expect(chooser.componentProps).toEqual({
          bluetoothTypeSearch: BluetoothTypes.SCALE,
          addScale: true,
        });
        expect(sheet.componentProps).toEqual({
          name: 'LUNAR-2',
          role: undefined,
          otherName: 'Decent Scale',
          otherRole: 'all',
        });
        expect(harness.stored().scale_setups).toEqual(
          two.scale_setups as never,
        );
        expect(harness.stored().scale_id).toBe('S1');
        expect(harness.bluetooth.useScale.calls.allArgs()).toContain(['S2']);
        // The page turned into the list: the focus is on the row of the new scale.
        await harness.settle();
        await new Promise((resolve) => requestAnimationFrame(resolve));
        expect(
          document.activeElement?.closest('[data-pane-page="waage-2"]'),
        ).not.toBeNull();
      });

      it('stores nothing when "Use for" closes without a role and connects the first scale again', async () => {
        await show(ScaleDeviceComponent, {
          scale_id: 'S1',
          known_bluetooth_devices: two.known_bluetooth_devices,
        });
        dismissWith({ data: { added } }, { role: 'cancel' });

        item('Add a second scale').click();
        await harness.settle();
        await harness.fixture.whenStable();

        expect(harness.stored().scale_setups).toBeUndefined();
        expect(harness.bluetooth.endScaleTrial.calls.any()).toBeTrue();
        expect(harness.bluetooth.leaveScale.calls.allArgs()).toContain(['S2']);
        expect(harness.bluetooth.connectScale.calls.allArgs()).toContain([
          'S1',
          'DECENT' as never,
        ]);
      });

      it('lists both scales with role and state, each opening its own page', async () => {
        await show(ScaleDeviceComponent, two);
        TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
        await harness.settle();

        expect(actions()).toEqual([]);
        const rows = [
          ...harness.element.querySelectorAll<HTMLElement>(
            'ion-item[data-pane-page^="waage-"]',
          ),
        ];
        expect(
          rows.map((row) => row.textContent.replace(/\s+/g, ' ').trim()),
        ).toEqual([
          'Decent Scale for everything · not connected',
          'LUNAR-2 for Filter · connected',
        ]);
        expect(
          harness.element.querySelector('[id="scale.commandDelay"]'),
        ).toBeNull();

        const navigate = spyOn(
          TestBed.inject(Router),
          'navigate',
        ).and.resolveTo(true);
        rows[1].click();
        expect(navigate.calls.mostRecent().args[0]).toEqual([
          '/home/profile/settings/geraete/waage-2',
        ]);
      });

      it('adds the battery to the row of the connected scale once it reported it, 0 % too', async () => {
        await show(ScaleDeviceComponent, two);
        const scale = new FakeScale('s2');
        TestBed.inject(DeviceState).setScale(scale);
        await harness.settle();
        const texts = () =>
          scaleRows().map((row) => row.textContent.replace(/\s+/g, ' ').trim());
        expect(texts()[1]).toBe('LUNAR-2 for Filter · connected');

        scale.reportBattery(80);
        await harness.settle();
        expect(texts()).toEqual([
          'Decent Scale for everything · not connected',
          'LUNAR-2 for Filter · connected · Battery 80%',
        ]);
        expect(rowName(scaleRows()[1])).toBe(
          'LUNAR-2, for Filter, connected, Battery 80%',
        );
        expect(rowName(scaleRows()[0])).toBe(
          'Decent Scale, for everything, not connected',
        );

        scale.reportBattery(0);
        await harness.settle();
        expect(texts()[1]).toBe('LUNAR-2 for Filter · connected · Battery 0%');

        TestBed.inject(DeviceState).setScale(null);
        await harness.settle();
        expect(texts()[1]).toBe('LUNAR-2 for Filter · not connected');
      });

      it('names the page of a scale after the scale and shows its setup', async () => {
        await show(DevicePageComponent, two, { page: 'waage-2' });

        const title = harness.element.querySelector('[role="heading"]');
        expect(title.textContent.trim()).toBe('LUNAR-2');
        expect(harness.element.querySelector('app-scale-setup')).not.toBeNull();
      });
    });

    describe('the page of one of two scales', () => {
      const two = {
        scale_id: 'S1',
        known_bluetooth_devices: [
          known({}),
          known({ id: 'S2', type: 'LUNAR', name: 'LUNAR-2' }),
        ],
        scale_setups: [
          { id: 'S1', role: 'all' },
          { id: 'S2', role: 'filter' },
        ],
      };

      async function showSetup(index: number, extra: object = {}) {
        await show(
          ScaleSetupComponent,
          { ...two, ...extra },
          { inputs: { index } },
        );
      }

      function button(text: string): HTMLElement {
        const found = [
          ...harness.element.querySelectorAll<HTMLElement>('ion-button'),
        ].find((each) => (each.textContent ?? '').includes(text));
        expect(found).withContext(text).toBeDefined();
        return found;
      }

      it('says its state, what it is used for, and connects it now', async () => {
        await showSetup(1);
        // The same pills below the card as on the page of one scale.
        expect(
          [
            ...harness.element.querySelectorAll(
              '.device-buttons ion-button.bq-secondary',
            ),
          ].map((each) => each.textContent.trim()),
        ).toEqual(['Connect', 'Switch device']);

        expect(nameOf(item('LUNAR-2')).replace(/\s+/g, ' ').trim()).toContain(
          'LUNAR-2 saved, not connected',
        );
        expect(nameOf(item('Use for'))).toContain('Filter');
        button('Connect').click();
        expect(harness.bluetooth.connectScale.calls.allArgs()).toContain([
          'S2',
          'LUNAR' as never,
        ]);

        TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
        await harness.settle();
        button('Disconnect').click();
        await harness.settle();
        expect(harness.bluetooth.leaveScale.calls.allArgs()).toContain(['S2']);
        expect(harness.stored().scale_setups).toEqual(
          two.scale_setups as never,
        );
      });

      it('says the battery with its state while connected, once reported, 0 % too', async () => {
        await showSetup(1);
        const scale = new FakeScale('S2');
        TestBed.inject(DeviceState).setScale(scale);
        await harness.settle();
        const state = () => nameOf(item('LUNAR-2')).replace(/\s+/g, ' ').trim();
        expect(state()).toBe('LUNAR-2 connected');

        // The text nodes as a screen reader joins them: no space is added
        // between spans, so the pause before the battery must be in the text.
        const spoken = () =>
          [...harness.element.querySelectorAll('.scale-status span')]
            .filter((each) => !each.closest('[aria-hidden="true"]'))
            .map((each) => each.textContent)
            .join('')
            .replace(/\s+/g, ' ')
            .trim();
        scale.reportBattery(80);
        await harness.settle();
        expect(spoken()).toBe('LUNAR-2 connected, Battery 80%');
        expect(
          harness.element.querySelector('.scale-status [aria-hidden="true"]')
            .textContent,
        ).toBe(' ·\u00a0');

        scale.reportBattery(0);
        await harness.settle();
        expect(spoken()).toBe('LUNAR-2 connected, Battery 0%');

        TestBed.inject(DeviceState).setScale(null);
        await harness.settle();
        expect(state()).not.toContain('Battery');
      });

      it('says no battery on the page of the scale that is not connected', async () => {
        await showSetup(0);
        const other = new FakeScale('S2');
        TestBed.inject(DeviceState).setScale(other);
        other.reportBattery(80);
        await harness.settle();

        expect(
          harness.element.querySelector('.scale-status').textContent,
        ).not.toContain('Battery');
      });

      it('says the battery in German with a space before the percent sign', async () => {
        await show(ScaleSetupComponent, two, {
          inputs: { index: 1 },
          language: 'de',
        });
        const scale = new FakeScale('S2');
        TestBed.inject(DeviceState).setScale(scale);
        scale.reportBattery(80);
        await harness.settle();

        expect(
          harness.element.querySelector('.scale-status').textContent,
        ).toContain('Akku 80\u00a0%');
      });

      it('says below the pills that connecting it disconnects the other scale, and gives it to Connect', async () => {
        await showSetup(1);
        const hint =
          'Connecting disconnects the other scale. Only one scale is connected at a time.';
        const note = () =>
          harness.element.querySelector<HTMLElement>('.connect-note');

        expect(note()?.textContent.trim()).toBe(hint);
        // Ionic moves the description into the button of its shadow root, where an id
        // below the pills could not be found.
        expect(
          button('Connect')
            .shadowRoot.querySelector('button')
            .getAttribute('aria-description'),
        ).toBe(hint);

        // Connected, there is nothing to connect: the note goes with the pill.
        TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
        await harness.settle();
        expect(note()).toBeNull();
      });

      it('shows its search, says how it ended and starts no second one meanwhile', async () => {
        await showSetup(1);
        const state = TestBed.inject(DeviceState);

        state.setScaleSearch({ id: 'S2', state: 'searching' });
        await harness.settle();
        expect(nameOf(item('LUNAR-2'))).toContain('searching …');
        expect(button('Connect').getAttribute('aria-disabled')).toBe('true');
        button('Connect').click();
        expect(harness.bluetooth.connectScale.calls.any()).toBeFalse();

        state.setScaleSearch({ id: 'S2', state: 'not-found' });
        await harness.settle();
        expect(nameOf(item('LUNAR-2'))).toContain('not found');
        expect(announce).toHaveBeenCalledWith('LUNAR-2, not found');
        expect(button('Connect').hasAttribute('aria-disabled')).toBeFalse();

        state.setScaleSearch({ id: 'S2', state: 'searching' });
        await harness.settle();
        state.setScaleSearch({ id: 'S2', state: 'permission' });
        await harness.settle();
        const why =
          'BeanConqueror may not use Bluetooth or the location, so it cannot find LUNAR-2.';
        expect(nameOf(item('LUNAR-2'))).toContain(why);
        expect(announce.calls.mostRecent().args[0]).toContain(why);
      });

      it('shows the connection mode for an Acaia on Android and hides the heartbeat in the open protocol mode', async () => {
        await show(ScaleSetupComponent, two, {
          inputs: { index: 1 },
          platforms: ['android'],
        });

        const modeRow = harness.element.querySelector(
          '[id="scale.setup.acaiaConnectionMode"]',
        );
        expect(modeRow).not.toBeNull();
        expect(modeRow?.textContent).toContain(
          'V3 - Acaia Open Protocol (recommended)',
        );
        expect(
          harness.element.querySelector('[id="scale.setup.acaiaHeartbeat"]'),
        ).toBeNull();
      });

      it('explains the connection mode below its row, as the scale page does before a scale is set up', async () => {
        await showSetup(1);

        expect(textBelow('scale.setup.acaiaConnectionMode')).toBe(MODE_HINT);
      });

      it('shows the old mode and the heartbeat timer on Android when an existing setup stored the former default, and switches to the open protocol mode', async () => {
        await show(
          ScaleSetupComponent,
          { ...two, bluetooth_scale_acaia_connection_mode: 'V2' },
          {
            inputs: { index: 1 },
            platforms: ['android'],
          },
        );

        const modeRow = harness.element.querySelector<HTMLElement>(
          '[id="scale.setup.acaiaConnectionMode"]',
        );
        expect(modeRow?.textContent).toContain('V1 - Old connection mode');
        expect(
          harness.element.querySelector('[id="scale.setup.acaiaHeartbeat"]'),
        ).not.toBeNull();

        await harness.choose('Acaia connection mode', 'V3');

        const offered = harness.offered();
        expect(offered.options.map((o) => o.value)).toEqual(['V3', 'V1']);
        expect(offered.value).toBe('V1');
        expect(
          harness.stored().scale_setups?.find((s) => s.id === 'S2')?.acaia_mode,
        ).toBe('V3');
        expect(
          harness.element.querySelector('[id="scale.setup.acaiaHeartbeat"]'),
        ).toBeNull();
      });

      describe('choosing another connection mode', () => {
        /** The calls to the connection in their order, each with the mode stored by then. */
        let calls: string[];

        async function given(connectedId?: string): Promise<void> {
          await show(
            ScaleSetupComponent,
            { ...two, bluetooth_scale_acaia_connection_mode: 'V2' },
            { inputs: { index: 1 }, platforms: ['android'] },
          );
          if (connectedId) {
            TestBed.inject(DeviceState).setScale(new FakeScale(connectedId));
            await harness.settle();
          }
          calls = [];
          const note = (call: string, id: string) =>
            calls.push(
              `${call} ${id} in ${setupValues(harness.stored(), id).acaiaMode}`,
            );
          harness.bluetooth.leaveScale.and.callFake((id) => {
            note('leave', id);
            return Promise.resolve(true);
          });
          harness.bluetooth.connectScale.and.callFake((id) => {
            note('connect', id);
            return Promise.resolve('connected' as never);
          });
        }

        it('connects the connected scale again once the mode is stored, as a connection keeps the mode it began with', async () => {
          await given('s2');

          await harness.choose('Acaia connection mode', 'V3');

          expect(calls).toEqual(['leave S2 in V3', 'connect S2 in V3']);
        });

        for (const [which, connectedId] of [
          ['no scale is', undefined],
          ['only the other scale is', 'S1'],
        ] as const) {
          it(`only stores the mode while ${which} connected`, async () => {
            await given(connectedId);

            await harness.choose('Acaia connection mode', 'V3');

            expect(setupValues(harness.stored(), 'S2').acaiaMode).toBe('V3');
            expect(calls).toEqual([]);
          });
        }

        it('keeps the connection when the mode could not be stored', async () => {
          await given('S2');
          spyOn(StorageClass, 'getMessagesShown').and.returnValue(0);
          harness.db.failingWrites.add('SETTINGS');

          await harness.choose('Acaia connection mode', 'V3');

          expect(harness.showMessage.calls.mostRecent().args[0]).toBe(
            'STORAGE_SAVE_FAILED',
          );
          expect(calls).toEqual([]);
        });

        it('keeps the connection when the same mode is chosen again', async () => {
          await given('S2');

          await harness.choose('Acaia connection mode', 'V1');

          expect(calls).toEqual([]);
        });
      });

      it('shows the heartbeat timer for an Acaia on iOS in legacy modes', async () => {
        await show(
          ScaleSetupComponent,
          { ...two, bluetooth_scale_acaia_connection_mode: 'V2' },
          {
            inputs: { index: 1 },
            platforms: ['ios'],
          },
        );

        const modeRow = harness.element.querySelector(
          '[id="scale.setup.acaiaConnectionMode"]',
        );
        expect(modeRow?.textContent).toContain('V2 - Previous connection mode');
        expect(
          harness.element.querySelector('[id="scale.setup.acaiaHeartbeat"]'),
        ).not.toBeNull();
      });

      for (const [platform, name] of [
        ['android', 'ACAIAS-P1A2B'],
        ['ios', 'UMBRA-1A2B'],
      ] as const) {
        it(`shows no values of Acaia for ${name} on ${platform}, which always uses the open protocol`, async () => {
          await show(
            ScaleSetupComponent,
            {
              ...two,
              bluetooth_scale_acaia_connection_mode: 'V2',
              known_bluetooth_devices: [
                known({}),
                known({ id: 'S2', type: 'LUNAR', name, label: 'Kitchen' }),
              ],
            },
            { inputs: { index: 1 }, platforms: [platform] },
          );

          for (const id of ['acaiaConnectionMode', 'acaiaHeartbeat']) {
            expect(harness.element.querySelector(`[id="scale.setup.${id}"]`))
              .withContext(id)
              .toBeNull();
          }
          expect(
            harness.element.querySelector('[id="scale.setup.commandDelay"]'),
          ).not.toBeNull();
        });
      }

      it('shows the values of Acaia for a scale whose name is not known', async () => {
        await showSetup(1, {
          bluetooth_scale_acaia_connection_mode: 'V2',
          known_bluetooth_devices: [
            known({}),
            known({ id: 'S2', type: 'LUNAR', name: '' }),
          ],
        });

        for (const id of ['acaiaConnectionMode', 'acaiaHeartbeat']) {
          expect(harness.element.querySelector(`[id="scale.setup.${id}"]`))
            .withContext(id)
            .not.toBeNull();
        }
      });

      it('shows no values of Acaia for another scale', async () => {
        await showSetup(1, {
          known_bluetooth_devices: [
            known({}),
            known({ id: 'S2', type: 'BOOKOOSCALE', name: 'BOOKOO_SC' }),
          ],
        });

        expect(
          harness.element.querySelector(
            '[id="scale.setup.acaiaConnectionMode"]',
          ),
        ).toBeNull();
        expect(
          harness.element.querySelector('[id="scale.setup.acaiaHeartbeat"]'),
        ).toBeNull();
        expect(
          harness.element.querySelector('[id="scale.setup.commandDelay"]'),
        ).not.toBeNull();
      });

      it('renames and forgets the scale on its page, then goes back to the scale page', async () => {
        await show(ScaleSetupComponent, two, {
          inputs: { index: 1 },
          pane: true,
        });
        const back = spyOn(TestBed.inject(ProfilePane), 'back');

        expect(item('Rename LUNAR-2')).toBeDefined();
        item('Forget LUNAR-2').click();
        await harness.settle();
        await harness.fixture.whenStable();

        expect(harness.showConfirm).toHaveBeenCalled();
        expect(
          harness.stored().known_bluetooth_devices.map((each) => each.id),
        ).toEqual(['S1']);
        expect(harness.stored().scale_setups).toEqual([
          { id: 'S1', role: 'all' },
        ] as never);
        expect(back).toHaveBeenCalled();
        // No scale is connected: the one left connects, as one scale does.
        expect(
          harness.bluetooth.connectScale.calls.allArgs().map((args) => args[0]),
        ).toEqual(['S1']);
      });

      /** Forgets the first scale on a phone; the arguments of going back. */
      async function forgetOnPhone(
        settings: Record<string, unknown>,
      ): Promise<unknown[]> {
        await show(ScaleSetupComponent, settings, { inputs: { index: 0 } });
        const navigateBack = jasmine
          .createSpy('navigateBack')
          .and.resolveTo(true);
        Object.assign(TestBed.inject(NavController), { navigateBack });
        item('Forget Decent Scale').click();
        await harness.settle();
        await harness.fixture.whenStable();
        return navigateBack.calls.mostRecent().args as unknown[];
      }

      it('on a phone goes back to the scale page with focus on the offer of a second scale while the other is left', async () => {
        expect(await forgetOnPhone(two)).toEqual([
          '/home/profile/settings/geraete/waage',
          { queryParams: { focus: 'scale.addSecond' } },
        ]);
      });

      it('on a phone goes back to the scale page with focus on Connect once no scale is left', async () => {
        expect(
          await forgetOnPhone({
            scale_id: 'S1',
            known_bluetooth_devices: [known({})],
          }),
        ).toEqual([
          '/home/profile/settings/geraete/waage',
          { queryParams: { focus: 'devices.scale' } },
        ]);
      });

      it('does not ask to disconnect a scale that is not connected when it is forgotten', async () => {
        // The scale for everything (scale_id) is not connected, the other one is.
        await showSetup(0);
        TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
        await harness.settle();
        harness.showConfirm.and.resolveTo('NO');

        item('Forget Decent Scale').click();
        await harness.settle();
        expect(harness.showConfirm.calls.mostRecent().args[0]).toBe(
          'KNOWN_DEVICES.FORGET_QUESTION',
        );
      });

      it('asks to disconnect the connected scale when it is forgotten', async () => {
        await showSetup(1);
        TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
        await harness.settle();
        harness.showConfirm.and.resolveTo('NO');

        item('Forget LUNAR-2').click();
        await harness.settle();
        expect(harness.showConfirm.calls.mostRecent().args[0]).toBe(
          'KNOWN_DEVICES.FORGET_ACTIVE_QUESTION',
        );
      });

      it('swaps the roles and offers to undo it', async () => {
        await showSetup(1);
        harness.modal.onWillDismiss.and.resolveTo({
          data: 'all',
          role: 'choose',
        });
        undo.and.resolveTo(true);

        item('Use for').click();
        await harness.settle();
        await harness.fixture.whenStable();
        await harness.settle();

        expect(
          (
            harness.modalCtrl.create.calls.mostRecent().args[0] as {
              componentProps: object;
            }
          ).componentProps,
        ).toEqual({
          name: 'LUNAR-2',
          role: 'filter',
          otherName: 'Decent Scale',
          otherRole: 'all',
        });
        expect(undo.calls.mostRecent().args).toEqual([
          'SCALE_ROLE.SWAPPED',
          { name: 'Decent Scale', role: 'Filter' },
        ]);
        // Undone: the roles of before.
        expect(harness.stored().scale_setups).toEqual(
          two.scale_setups as never,
        );
        expect(announceUndone).toHaveBeenCalled();
      });

      it('gives both scales their own values back when the swap is undone', async () => {
        await showSetup(1, {
          bluetooth_scale_stay_connected: true,
          bluetooth_command_delay: 120,
          bluetooth_scale_acaia_connection_mode: 'V2',
          acaia_heartbeat_command_delay: 700,
          scale_setups: [
            { id: 'S1', role: 'all' },
            {
              id: 'S2',
              role: 'filter',
              stay_connected: false,
              command_delay: 300,
              acaia_mode: 'V3',
              acaia_heartbeat: 500,
            },
          ],
        });
        const values = () =>
          ['S1', 'S2'].map((id) => setupValues(harness.stored(), id));
        const before = values();
        harness.modal.onWillDismiss.and.resolveTo({
          data: 'all',
          role: 'choose',
        });
        let swappedDelay: number;
        undo.and.callFake(() => {
          swappedDelay = harness.stored().bluetooth_command_delay;
          return Promise.resolve(true);
        });

        item('Use for').click();
        await harness.settle();
        await harness.fixture.whenStable();
        await harness.settle();

        // The values of the scale for everything are the global ones.
        expect(swappedDelay).toBe(300);
        expect(announceUndone).toHaveBeenCalled();
        expect(values()).toEqual(before);
      });

      it('keeps its own values, and switches its device keeping the role', async () => {
        await showSetup(1);

        toggle('Keep scale connected').dispatchEvent(
          new CustomEvent('ionChange', { detail: { checked: true } }),
        );
        await harness.settle();
        expect(harness.stored().scale_setups).toEqual([
          { id: 'S1', role: 'all' },
          { id: 'S2', role: 'filter', stay_connected: true },
        ] as never);
        expect(harness.stored().bluetooth_scale_stay_connected).toBeFalse();

        button('Switch device').click();
        await harness.settle();
        expect(
          (
            harness.modalCtrl.create.calls.mostRecent().args[0] as {
              componentProps: object;
            }
          ).componentProps,
        ).toEqual({
          bluetoothTypeSearch: BluetoothTypes.SCALE,
          replaceId: 'S2',
        });
      });

      it('shows nothing of a scale that is gone', async () => {
        await showSetup(1, { scale_setups: [{ id: 'S1', role: 'all' }] });

        expect(harness.element.textContent).toContain('Not set up');
      });

      it('puts the live weight of the connected scale in its card as a list item', async () => {
        await showSetup(0);
        TestBed.inject(DeviceState).setScale(new FakeScale('S1'));
        await harness.settle();

        expect(liveWeightRole()).toBe('listitem');
      });
    });

    // The card is a list (role="list"), which may hold list items only.
    function liveWeightRole(): string | null {
      return harness.element
        .querySelector('.live-card ion-list > app-live-weight')
        .getAttribute('role');
    }

    it('shows the live weight in a card below the pills while no scale is set up', async () => {
      await show(ScaleDeviceComponent);
      const buttons = harness.element.querySelector(
        'app-device-connection .device-buttons',
      );
      const live = harness.element.querySelector(
        'app-device-connection .live-card app-live-weight',
      );

      expect(live).not.toBeNull();
      expect(
        buttons.compareDocumentPosition(live) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(liveWeightRole()).toBe('listitem');
    });

    it('keeps the connection in the background in the card of the connection', async () => {
      await show(ScaleDeviceComponent);

      expect(
        harness.element.querySelector(
          'app-device-connection ion-list [id="scale.stayConnected"]',
        ),
      ).not.toBeNull();
    });

    it('stores a switch at once', async () => {
      await show(ScaleDeviceComponent, { scale_id: 'S1' });

      await switchTo('Tare scale on new brew', false);

      expect(harness.stored().bluetooth_scale_tare_on_brew).toBe(false);
      expect(harness.stored().scale_id).toBe('S1');
    });

    it('shows the full screen setting once, as a link to the live graph', async () => {
      await show(ScaleDeviceComponent, {
        bluetooth_scale_maximize_on_start_timer: true,
      });

      expect(
        toggles().filter((each) => nameOf(each).includes('Maximize')),
      ).toEqual([]);
      expect(nameOf(item('Live graph'))).toContain('Full screen on');
    });

    it('counts the rarely used rows in the open protocol mode: two values, the log and the reset', async () => {
      await show(ScaleDeviceComponent);

      expect(nameOf(item('Troubleshooting & expert'))).toContain(
        '4 rarely used',
      );
    });

    it('counts the heartbeat timer in a legacy mode as a fifth', async () => {
      await show(
        ScaleDeviceComponent,
        { bluetooth_scale_acaia_connection_mode: 'V2' },
        { platforms: ['ios'] },
      );

      expect(nameOf(item('Troubleshooting & expert'))).toContain(
        '5 rarely used',
      );
    });

    it('counts the log and the reset of the pressure sensor', async () => {
      await show(PressureDeviceComponent);

      expect(nameOf(item('Troubleshooting & expert'))).toContain(
        '2 rarely used',
      );
    });

    it('resets its values after asking, with one write, and takes it back', async () => {
      await show(ScaleDeviceComponent, {
        scale_id: 'S1',
        bluetooth_log: true,
        bluetooth_command_delay: 400,
        bluetooth_scale_maximize_on_start_timer: true,
      });
      undo.and.resolveTo(true);
      const writes = spyOn(
        TestBed.inject(SettingsStore),
        'update',
      ).and.callThrough();

      item('Reset to defaults').click();
      await until(() => undo.calls.count() > 0);
      await harness.fixture.whenStable();

      expect(confirm).toHaveBeenCalledOnceWith(
        'DEVICES.RESET_QUESTION',
        'DEVICES.RESET_TITLE',
        'RESET',
        'CANCEL',
        true,
        { name: 'Scale', count: 1 },
      );
      expect(undo).toHaveBeenCalledOnceWith('DEVICES.RESET_DONE', {
        name: 'Scale',
      });
      expect(writes).toHaveBeenCalledTimes(2);
      const stored = harness.stored();
      expect(stored.bluetooth_command_delay).toBe(400);
      expect(stored.scale_id).toBe('S1');
      expect(stored.bluetooth_log).toBeTrue();
      expect(stored.bluetooth_scale_maximize_on_start_timer).toBeTrue();
    });

    it('takes back only the values not changed again while Undo was offered, and says so', async () => {
      await show(ScaleDeviceComponent, {
        bluetooth_command_delay: 400,
        bluetooth_scale_tare_on_brew: false,
      });
      undo.and.callFake(async () => {
        await TestBed.inject(SettingsStore).update((draft) => {
          draft.bluetooth_command_delay = 120;
        });
        return true;
      });

      item('Reset to defaults').click();
      await until(() => announceUndone.calls.count() > 0);
      await harness.fixture.whenStable();

      const stored = harness.stored();
      expect(stored.bluetooth_command_delay).toBe(120);
      expect(stored.bluetooth_scale_tare_on_brew).toBeFalse();
    });

    it('keeps the defaults when the reset is not undone', async () => {
      await show(ScaleDeviceComponent, { bluetooth_command_delay: 400 });

      item('Reset to defaults').click();
      await until(() => undo.calls.count() > 0);
      await harness.fixture.whenStable();

      expect(harness.stored().bluetooth_command_delay).toBe(50);
    });

    it('writes nothing when the reset is cancelled', async () => {
      await show(ScaleDeviceComponent, { bluetooth_command_delay: 400 });
      confirm.and.resolveTo('NO');

      item('Reset to defaults').click();
      await until(() => confirm.calls.count() > 0);
      await harness.settle();

      expect(harness.stored().bluetooth_command_delay).toBe(400);
      expect(undo).not.toHaveBeenCalled();
    });

    it('says so when every value has its default', async () => {
      await show(ScaleDeviceComponent);

      item('Reset to defaults').click();
      await until(() => infoToast.calls.count() > 0);

      expect(infoToast).toHaveBeenCalledOnceWith('DEVICES.RESET_NOTHING');
      expect(confirm).not.toHaveBeenCalled();
    });
  });

  describe('live weight', () => {
    // A screen reader says numbers in the language of the device.
    beforeEach(() => {
      spyOnProperty(navigator, 'language').and.returnValue('en-US');
    });

    it('asks to connect the scale when none is connected', async () => {
      await show(ScaleDeviceComponent);

      expect(
        harness.element.querySelector('app-live-weight').textContent,
      ).toContain('When the scale is connected');
    });

    it('shows the weight without a live region and announces each mark once', async () => {
      // On the page of the scale, once it is set up.
      await show(
        ScaleSetupComponent,
        {
          scale_id: 'S1',
          bluetooth_scale_first_drip_threshold: 0.2,
          bluetooth_scale_listening_threshold_active: true,
          bluetooth_scale_listening_threshold_start: 1,
        },
        { inputs: { index: 0 } },
      );
      const scale = new FakeScale('S1');
      TestBed.inject(DeviceState).setScale(scale);
      await harness.settle();
      const weigh = async (actual: number) => {
        scale.weightChange.emit({
          actual,
          old: 0,
          smoothed: actual,
          oldSmoothed: 0,
          notMutatedWeight: actual,
          stable: true,
        });
        await harness.settle();
      };
      const live = harness.element.querySelector('app-live-weight');
      const reached = () => live.querySelector('.reached').textContent;

      await weigh(0.5);
      expect(live.querySelector('.weight').textContent).toContain('0.5 g');
      // Only the Announcer speaks: no live region of its own.
      expect(live.querySelector('[role="status"], [aria-live]')).toBeNull();
      expect(reached()).toBe('First drip detected from 0.2 g');
      expect(announce.calls.allArgs()).toEqual([
        ['First drip detected from 0.2 g'],
      ]);

      await weigh(0.6);
      await weigh(1.2);
      expect(reached()).toBe('The timer would start now (from 1.0 g)');
      expect(announce.calls.allArgs()).toEqual([
        ['First drip detected from 0.2 g'],
        ['The timer would start now (from 1 g)'],
      ]);
      const marks = [...live.querySelectorAll<HTMLElement>('.mark')];
      expect(marks.length).toBe(2);
      // Placed from the start side, as the fill grows, also right to left.
      expect(marks[0].style.insetInlineStart).not.toBe('');
      expect(marks[0].style.left).toBe('');

      announce.calls.reset();
      (
        [...live.querySelectorAll('ion-button')].find((each) =>
          each.textContent.includes('Announce'),
        ) as HTMLElement
      ).click();
      expect(announce).toHaveBeenCalledOnceWith('1.2 grams');
    });

    it('shows the weight in the language of the app and says it in that of the device', async () => {
      await show(
        ScaleSetupComponent,
        { scale_id: 'S1', bluetooth_scale_first_drip_threshold: 0.2 },
        { language: 'de', inputs: { index: 0 } },
      );
      const scale = new FakeScale('S1');
      TestBed.inject(DeviceState).setScale(scale);
      await harness.settle();
      scale.weightChange.emit({
        actual: 0.5,
        old: 0,
        smoothed: 0.5,
        oldSmoothed: 0,
        notMutatedWeight: 0.5,
        stable: true,
      });
      await harness.settle();
      const live = harness.element.querySelector('app-live-weight');

      expect(live.querySelector('.weight').textContent).toContain('0,5 g');
      expect(live.querySelector('.legend').textContent).toContain('0,2 g');
      expect(live.querySelector('.reached').textContent).toContain('0,2 g');
      expect(announce.calls.mostRecent().args[0]).toContain('0.2 g');
    });

    it('tares the scale and reports when that fails', async () => {
      await show(
        ScaleSetupComponent,
        { scale_id: 'S1' },
        { inputs: { index: 0 } },
      );
      const scale = new FakeScale('S1');
      const tare = spyOn(scale, 'tare').and.rejectWith(new Error('gone'));
      TestBed.inject(DeviceState).setScale(scale);
      await harness.settle();

      harness.element
        .querySelector<HTMLElement>('app-live-weight ion-button')
        .click();
      await until(() => infoToast.calls.count() > 0);

      expect(tare).toHaveBeenCalled();
      expect(infoToast).toHaveBeenCalledOnceWith('DEVICES.LIVE.TARE_FAILED');
    });
  });

  describe('live graph', () => {
    it('has the one switch that maximises the graph of scale and pressure sensor', async () => {
      await show(LiveGraphSettingsComponent);

      expect(
        toggles().filter((each) => nameOf(each).includes('Maximize')).length,
      ).toBe(1);
      await switchTo('Maximize realtime graphic on timer start', true);

      expect(harness.stored().bluetooth_scale_maximize_on_start_timer).toBe(
        true,
      );
    });
  });

  describe('pressure sensor, thermometer, refractometer', () => {
    it('show the pressure sensor without a switch to maximise', async () => {
      await show(PressureDeviceComponent, { pressure_threshold_active: true });

      expect(nameOf(item('Live graph'))).toContain('Full screen on');
      expect(
        toggles().filter((each) => nameOf(each).includes('Maximize')),
      ).toEqual([]);
    });

    it('says the battery of the connected pressure sensor once it reported it, 0 % too', async () => {
      await show(PressureDeviceComponent, {
        pressure_id: 'P1',
        pressure_type: 'POPSICLE',
      });
      const status = () =>
        harness.element
          .querySelector('.bq-status')
          .textContent.replace(/\s+/g, ' ')
          .trim();
      const sensor = new FakePressure('P1');
      TestBed.inject(DeviceState).setPressureDevice(sensor);
      await harness.settle();
      expect(status()).not.toContain('Battery');

      sensor.reportBattery(80);
      await harness.settle();
      expect(status()).toMatch(/POPSICLE connected\s?,.*Battery 80%$/);

      sensor.reportBattery(0);
      await harness.settle();
      expect(status()).toContain('Battery 0%');

      TestBed.inject(DeviceState).setPressureDevice(null);
      await harness.settle();
      expect(status()).not.toContain('Battery');
    });

    it('links the one Bluetooth log to the logs page and says whether it is on', async () => {
      await show(PressureDeviceComponent, { bluetooth_log: true });
      const navigate = spyOn(
        TestBed.inject(Router),
        'navigateByUrl',
      ).and.resolveTo(true);

      const log = item('Bluetooth log file');
      expect(nameOf(log)).toContain('On · in Info & help › Logs');
      expect(toggles().filter((each) => nameOf(each).includes('log'))).toEqual(
        [],
      );
      log.click();
      expect(navigate.calls.mostRecent().args[0].toString()).toBe(
        '/home/profile/info/logs?focus=logs.bluetooth',
      );
    });

    for (const [name, page] of [
      ['scale', ScaleDeviceComponent],
      ['pressure sensor', PressureDeviceComponent],
      ['thermometer', TemperatureDeviceComponent],
      ['refractometer', RefractometerDeviceComponent],
    ] as [string, new (...args: never[]) => unknown][]) {
      it(`links the page of the ${name} to the compatible devices on the website instead of listing them`, async () => {
        await show(page);
        const links = harness.element.querySelectorAll<HTMLAnchorElement>(
          'app-compatible-devices-link a',
        );
        expect(links.length).toBe(1);
        expect(links[0].textContent).toContain(
          'Compatible devices on beanconqueror.com',
        );
        expect(harness.element.textContent).not.toContain('Supported');

        const click = new MouseEvent('click', { cancelable: true });
        links[0].dispatchEvent(click);
        expect(click.defaultPrevented).toBeTrue();
        expect(openExternalWebpage).toHaveBeenCalledOnceWith(
          'https://beanconqueror.com/blog/compatible-devices/',
        );
      });
    }

    it('stores the values of the thermometer', async () => {
      await show(TemperatureDeviceComponent, {
        temperature_threshold_temp: 90,
      });
      const field = harness.stepper('Start timer from');
      expect(field?.value).toBe('Off');

      await harness.typeInto(field, '93,5');

      expect(harness.stored().temperature_threshold_active).toBeTrue();
      expect(harness.stored().temperature_threshold_temp).toBe(93.5);
      expect(headings()).toContain('Automation');
    });

    it('resets the pressure sensor without touching the scale', async () => {
      await show(PressureDeviceComponent, {
        pressure_threshold_bar: 3,
        bluetooth_command_delay: 400,
      });

      item('Reset to defaults').click();
      await until(() => undo.calls.count() > 0);
      await harness.fixture.whenStable();

      expect(harness.stored().pressure_threshold_bar).toBe(0.5);
      expect(harness.stored().bluetooth_command_delay).toBe(400);
    });

    it('applies the refractometer settings to the connected device', async () => {
      await show(RefractometerDeviceComponent, {
        refractometer_id: 'R1',
        refractometer_auto_test: true,
      });
      const device = new FakeRefractometer('R1');
      const setAutoTest = spyOn(
        device as unknown as { setAutoTest(value: boolean): void },
        'setAutoTest',
      );
      TestBed.inject(DeviceState).setRefractometerDevice(device);

      await switchTo('Auto Test', false);
      expect(harness.stored().refractometer_auto_test).toBeFalse();
      expect(setAutoTest).toHaveBeenCalledWith(false);

      setAutoTest.calls.reset();
      await switchTo('Auto Test', true);
      item('Reset to defaults').click();
      await until(() => undo.calls.count() > 0);
      await harness.fixture.whenStable();
      expect(setAutoTest).toHaveBeenCalledWith(false);
    });
  });

  describe('known devices of all kinds', () => {
    it('heads the list of each kind with the kind', async () => {
      await show(KnownDevicesAllComponent, {
        scale_id: 'S1',
        known_bluetooth_devices: [
          known({}),
          known({ kind: BluetoothTypes.TDS, id: 'R1', name: 'R2' }),
        ],
      });

      expect(headings()).toEqual([
        'Bluetooth devices',
        'Scale',
        'Refractometer',
      ]);
      expect(harness.element.textContent).not.toContain('No devices saved.');
    });

    it('says when no device is saved', async () => {
      await show(KnownDevicesAllComponent);

      expect(harness.element.textContent).toContain('No devices saved.');
    });
  });

  describe('beside the hub on a wide tablet', () => {
    it('opens the page of a row in the pane instead of leaving the hub', async () => {
      await show(DevicesOverviewComponent, {}, { pane: true });
      const pane = TestBed.inject(ProfilePane);

      for (const [row, page] of [
        ['Scale', 'waage'],
        ['Known devices', 'bekannte-geraete'],
        ['Live graph', 'live-graph'],
      ] as const) {
        expect(item(row).getAttribute('href')).withContext(row).toBeNull();
        item(row).click();
        expect(pane.target()).withContext(row).toEqual({
          page,
          focus: undefined,
        });
      }
    });

    it('opens the logs with focus on the Bluetooth log switch and the live graph from a device', async () => {
      await show(ScaleDeviceComponent, {}, { pane: true });
      const pane = TestBed.inject(ProfilePane);

      item('Bluetooth log file').click();
      expect(pane.target()).toEqual({ page: 'logs', focus: 'logs.bluetooth' });
      item('Live graph').click();
      expect(pane.target()).toEqual({ page: 'live-graph', focus: undefined });
    });

    it('opens the page of a row on a phone, the row staying one button', async () => {
      await show(DevicesOverviewComponent);
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
        true,
      );

      expect(item('Scale').getAttribute('href')).toBeNull();
      item('Scale').click();
      expect(navigate).toHaveBeenCalledOnceWith(
        ['/home/profile/settings/geraete/waage'],
        undefined,
      );
    });
  });

  describe('page', () => {
    it('shows the page of the route with its title as the heading', async () => {
      await show(DevicePageComponent, {}, { page: 'drucksensor' });

      const title = harness.element.querySelector('[role="heading"]');
      expect(title.getAttribute('aria-level')).toBe('1');
      expect(title.textContent.trim()).toBe('Pressure sensor');
      expect(
        harness.element.querySelector('app-pressure-device'),
      ).not.toBeNull();
    });

    it('holds the sliders while the page scrolls', async () => {
      await show(DevicePageComponent, {}, { page: 'live-graph' });
      const { scroll } = harness.component as {
        scroll: ScrollLock;
      };

      scroll.start();
      expect(scroll.scrolling()).toBeTrue();
      jasmine.clock().install();
      try {
        scroll.end();
        jasmine.clock().tick(1000);
      } finally {
        jasmine.clock().uninstall();
      }
      expect(scroll.scrolling()).toBeFalse();
    });
  });
});

async function until(condition: () => boolean): Promise<void> {
  for (let tick = 0; tick < 200 && !condition(); tick++) {
    await new Promise((resolve) => setTimeout(resolve));
  }
}

describe('routes of the devices group', () => {
  it('hangs a page per device below the group, before the group route', async () => {
    const paths = homeRoutes.map((route) => route.path);
    const group = paths.indexOf('profile/settings/:group');
    for (const page of ['waage', 'live-graph', 'bekannte-geraete']) {
      const index = paths.indexOf(`profile/settings/geraete/${page}`);
      expect(index).withContext(page).toBeGreaterThan(-1);
      expect(index).withContext(page).toBeLessThan(group);
      expect(homeRoutes[index].data).toEqual({ page });
    }
    const loaded = await homeRoutes
      .find((route) => route.path === 'profile/settings/geraete/waage')
      .loadComponent();
    // The router takes the default export of the module.
    expect(
      (loaded as { default: unknown }).default === DevicePageComponent,
    ).toBeTrue();
  });
});
