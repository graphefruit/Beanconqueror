import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';

import { NavController } from '@ionic/angular';

import { BluetoothTypes } from '../../../../classes/devices';
import { Logger } from '../../../../classes/devices/common/logger';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import { StorageClass } from '../../../../classes/storageClass';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { IKnownBluetoothDevice } from '../../../../interfaces/settings/iKnownBluetoothDevice';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { LocalNetworkAccess } from '../../../../services/local-network-access.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIHelper } from '../../../../services/uiHelper';
import { UIToast } from '../../../../services/uiToast';
import {
  FakePressure,
  FakeRefractometer,
  FakeScale,
} from '../../../../stores/devices/__tests__/fake-devices';
import {
  DeviceState,
  ScaleSearch,
} from '../../../../stores/devices/device-state';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { setupValues } from '../../../../stores/settings/scale-role-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { accessibleName } from '../../../../test-utils/accessible-name';
import { FakeBluetoothAccess } from '../../../../test-utils/fake-bluetooth-access';
import {
  nameOf,
  SectionHarness,
} from '../../../../test-utils/settings-section-harness';
import { routes as homeRoutes } from '../../../home/home.routes';
import { ScrollLock } from '../../../settings/group/scroll-lock';
import { ProfilePane } from '../../profile-pane';
import { DevicePageComponent } from '../device-page.component';
import { DevicesOverviewComponent } from '../devices-overview.component';
import { DEVICE_ROUTES } from '../devices.routes';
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
      /** The query of the route, e.g. a setting to focus. */
      query?: Record<string, string>;
      pane?: boolean;
      language?: 'en' | 'de';
      inputs?: Record<string, unknown>;
    } = {},
  ): Promise<HTMLElement> {
    preparations = signal([]);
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
      {
        provide: UIToast,
        useValue: {
          showUndoToast: undo,
          showNoteToast: infoToast,
          showErrorToast: infoToast,
          announceUndone,
        },
      },
      { provide: Announcer, useValue: { announce } },
      { provide: NavController, useValue: {} },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            data: { page: options.page ?? 'waage' },
            queryParamMap: convertToParamMap(options.query ?? {}),
          },
        },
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

  /** Ionic hands the name of Back on to the button in its shadow root. */
  function backName(): string {
    return harness.element
      .querySelector('ion-back-button')
      .shadowRoot.querySelector('button')
      .getAttribute('aria-label');
  }

  /** The head of the device of a page, in what it shows. */
  function head() {
    const at = harness.element.querySelector('app-device-head');
    const text = (each: Element) =>
      each.textContent.replace(/\s+/g, ' ').trim();
    const standing = at.querySelector('app-standing');
    return {
      name: text(at.querySelector('h2')),
      details: [...at.querySelectorAll('.part')].map(
        (part) => text(part).split(/\s*[·,]/)[0],
      ),
      word: standing && text(standing),
      hasFullDot: !!standing?.classList.contains('on'),
      ground: at.querySelector('.tile').getAttribute('data-state'),
      keys: headKeys().map(text),
      red: headKeys()
        .filter((key) => key.classList.contains('bq-outline-pill-main'))
        .map(text),
      below: [...at.querySelectorAll('.keys :is(p, app-button-hint)')].map(
        text,
      ),
    };
  }

  function headKeys(): HTMLElement[] {
    return [
      ...harness.element.querySelectorAll<HTMLElement>(
        'app-device-head button',
      ),
    ];
  }

  /** What stands below the name, and the word of the state. */
  function statusLine(): string {
    const { details, word } = head();
    return [...details, word].join(' · ');
  }

  async function pressKey(text: string): Promise<void> {
    headKeys()
      .find((key) => key.textContent.trim() === text)
      .click();
    await harness.settle();
  }

  describe('overview', () => {
    const kindRow = (page: string) =>
      harness.element.querySelector(`[data-pane-page="${page}"]`);
    /** Ionic hands the name of a row on to the button in its shadow root. */
    const rowName = (page: string) =>
      kindRow(page)
        .shadowRoot.querySelector('button')
        .getAttribute('aria-label');

    it('shows each kind with its sign, its device and how that stands, a dot and a word', async () => {
      await show(DevicesOverviewComponent, {
        scale_id: 'S1',
        pressure_id: 'P1',
        pressure_type: 'POPSICLE',
        known_bluetooth_devices: [known({})],
      });
      TestBed.inject(DeviceState).setScale(new FakeScale('S1'));
      await harness.settle();

      const shown = ['waage', 'drucksensor', 'thermometer'].map((page) => {
        const row = kindRow(page);
        const standing = row.querySelector('app-standing');
        return {
          line: accessibleName(row),
          said: rowName(page),
          hasFullDot: standing?.classList.contains('on'),
          sign: row.querySelector('ion-icon').getAttribute('name'),
        };
      });
      expect(shown).toEqual([
        {
          line: 'Scale Decent Scale · S1 connected',
          said: 'Scale, Decent Scale, S1, connected',
          hasFullDot: true,
          sign: 'beanconqueror-nodo-kitchen-scale',
        },
        {
          line: 'Pressure sensor POPSICLE · P1 not connected',
          said: 'Pressure sensor, POPSICLE, P1, not connected',
          hasFullDot: false,
          sign: 'beanconqueror-nodo-gauge',
        },
        {
          line: 'Thermometer Not set up',
          said: 'Thermometer, Not set up',
          hasFullDot: undefined,
          sign: 'beanconqueror-nodo-thermometer',
        },
      ]);
      // No count below the known devices.
      expect(nameOf(item('Known devices')).trim()).toBe('Known devices');
      expect(headings()).toEqual(['Bluetooth devices', 'For all devices']);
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
      expect(rowName('waage')).toBe(
        'Scale, Decent Scale, S1, 2 scales, not connected',
      );

      TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
      await harness.settle();

      expect(rowName('waage')).toBe('Scale, LUNAR-2, S2, 2 scales, connected');
      expect(accessibleName(kindRow('waage'))).toContain(
        'LUNAR-2 · S2 2 scales connected',
      );
    });

    it('lists one sensor for pressure and temperature under both kinds', async () => {
      await show(DevicesOverviewComponent, {
        pressure_id: 'G1',
        temperature_id: 'G1',
        known_bluetooth_devices: [
          known({ kind: BluetoothTypes.PRESSURE, id: 'G1', name: 'Geisinger' }),
          known({
            kind: BluetoothTypes.TEMPERATURE,
            id: 'G1',
            name: 'Geisinger',
          }),
        ],
      });

      expect(['drucksensor', 'thermometer'].map(rowName)).toEqual([
        'Pressure sensor, Geisinger, G1, not connected',
        'Thermometer, Geisinger, G1, not connected',
      ]);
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

    it('lists no machines: a machine is connected on its method', async () => {
      await show(DevicesOverviewComponent);
      preparations.set([
        method('Espresso', PreparationDeviceType.MOVE2),
        method('Sanremo', PreparationDeviceType.SANREMO_YOU),
      ]);
      await harness.settle();

      const rows = items().filter((row) => !row.querySelector('ion-toggle'));
      expect(rows.map(nameOf).join(' ')).not.toMatch(/Move 2|Sanremo|machine/i);
      expect(harness.element.querySelector('app-thumb')).toBeNull();
    });

    it('ends the rows that open a page in a chevron', async () => {
      await show(DevicesOverviewComponent);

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
        ?.closest('app-choice-row')
        ?.querySelector('.description')
        ?.textContent.trim();
    }

    const MODE_HINT =
      'V3 is recommended for all Acaia scales. Use an older mode only if the connection causes trouble.';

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

    it('has all of the one scale here: its connection, the offer of another one, its values', async () => {
      await show(ScaleDeviceComponent, {
        scale_id: 'S1',
        known_bluetooth_devices: [known({})],
      });

      expect(head().name).toBe('Decent Scale');
      expect(scaleRows()).toEqual([]);
      expect(nameOf(item('Separate scale'))).toContain(
        'The app picks the right one for each method.',
      );
      const ids = [
        'devices.scale',
        'scale.setup.status',
        'scale.setup.stayConnected',
        'scale.addSecond',
        'scale.setup.commandDelay',
      ].filter((id) => !harness.element.querySelector(`[id="${id}"]`));
      expect(ids).toEqual([]);
      expect(headings()).toEqual([
        'Decent Scale',
        'Connection',
        'When opening a brew',
        'When the timer starts',
        'Espresso',
        'Readings',
      ]);
    });

    /** What the fold of the rare settings says it holds. */
    const rareOnes = () =>
      /(\d+) rarely used/.exec(nameOf(item('Troubleshooting & expert')))?.[1];

    for (const [name, scale, inV3, inV1] of [
      ['an Acaia', known({ type: 'LUNAR', name: 'LUNAR-1' }), '4', '5'],
      ['a scale of unknown type', undefined, '4', '5'],
      [
        'an Acaia that always speaks the open protocol',
        known({ type: 'LUNAR', name: 'UMBRA-1A2B' }),
        '3',
        '3',
      ],
      ['another scale', known({}), '3', '3'],
    ] as const) {
      it(`counts the rare settings of ${name}`, async () => {
        await show(
          ScaleDeviceComponent,
          {
            scale_id: 'S1',
            known_bluetooth_devices: scale ? [scale] : [],
            bluetooth_scale_acaia_connection_mode: 'V3',
          },
          { platforms: ['android'] },
        );
        const controls = () =>
          harness.element.querySelectorAll(
            'ion-accordion :is(ion-range, app-choice-row)',
          ).length + 2;
        expect(rareOnes()).toBe(inV3);
        expect(String(controls())).toBe(inV3);

        await TestBed.inject(SettingsStore).update((draft) => {
          draft.bluetooth_scale_acaia_connection_mode = 'V1';
        });
        await harness.settle();
        expect(rareOnes()).toBe(inV1);
        expect(String(controls())).toBe(inV1);
      });
    }

    it('leads from no scale to one and two and back on the same page, each with what belongs there', async () => {
      await show(ScaleDeviceComponent);
      const shown = () => ({
        keys: headKeys().length,
        rows: scaleRows().length,
        adds: items().filter((each) => each.id === 'scale.addSecond').length,
        rare: rareOnes(),
      });
      const store = async (ids: string[]) => {
        await TestBed.inject(SettingsStore).update((draft) => {
          draft.scale_id = ids[0] ?? '';
          draft.known_bluetooth_devices = ids.map((id) => known({ id }));
          draft.scale_setups = ids.map((id, index) => ({
            id,
            role: index === 0 ? 'all' : 'filter',
          }));
        });
        await harness.settle();
      };
      const steps = [shown()];
      for (const ids of [['S1'], ['S1', 'S2'], ['S1'], []]) {
        await store(ids);
        steps.push(shown());
      }

      const none = { keys: 1, rows: 0, adds: 0, rare: '4' };
      const one = { keys: 2, rows: 0, adds: 1, rare: '3' };
      const two = { keys: 0, rows: 2, adds: 0, rare: '2' };
      expect(steps).toEqual([none, one, two, one, none]);
    });

    describe('the one scale', () => {
      const one = { scale_id: 'S1', known_bluetooth_devices: [known({})] };

      /** The row that opens renaming and forgetting. */
      function status(): HTMLElement {
        return harness.element.querySelector('[id="scale.setup.status"]');
      }

      async function showOne(extra: object = {}, platforms: string[] = []) {
        await show(ScaleDeviceComponent, { ...one, ...extra }, { platforms });
      }

      it('says the end of its id and its state in its head, no date and no role alone', async () => {
        await showOne({
          date_format: 'YYYY-MM-DD',
          known_bluetooth_devices: [
            known({
              last_connected: new Date(2025, 10, 24, 12).getTime() / 1000,
            }),
          ],
        });

        expect(head()).toEqual({
          name: 'Decent Scale',
          details: ['S1'],
          word: 'not connected',
          hasFullDot: false,
          ground: 'saved',
          keys: ['Connect', 'Switch device'],
          red: [],
          // Alone, connecting it disconnects nothing else.
          below: [],
        });
        expect(nameOf(status()).trim()).toBe('Rename · Forget');
        expect(status().getAttribute('aria-haspopup')).toBe('dialog');
        expect(harness.element.textContent).not.toContain('2025');
        expect(
          harness.element
            .querySelector('[id="devices.scale"]')
            .hasAttribute('aria-description'),
        ).toBeFalse();
        // Alone it is for everything: nothing to choose, nothing to say.
        expect(harness.element.querySelector('[id="scale.useFor"]')).toBeNull();

        TestBed.inject(DeviceState).setScale(new FakeScale('S1'));
        await harness.settle();

        expect(statusLine()).toBe('S1 · connected');
        expect(head().ground).toBe('connected');
        expect(head().hasFullDot).toBeTrue();
      });

      it('disconnects it and keeps it saved; forgetting is in the sheet of its row', async () => {
        await showOne();
        TestBed.inject(DeviceState).setScale(new FakeScale('S1'));
        await harness.settle();

        expect(head().keys).toEqual(['Disconnect', 'Switch device']);
        await pressKey('Disconnect');

        expect(harness.bluetooth.leaveScale.calls.allArgs()).toContain(['S1']);
        expect(harness.stored().scale_id).toBe('S1');
        expect(harness.stored().scale_setups).toBeUndefined();
        // Nothing forgets it at once.
        expect(
          items()
            .map(nameOf)
            .filter((name) => name.includes('Forget')),
        ).toEqual(['Rename · Forget']);
      });

      it('renames the scale in use that older versions did not list, by its type', async () => {
        await showOne({ scale_type: 'LUNAR', known_bluetooth_devices: [] });
        harness.modal.onWillDismiss.and.resolveTo({
          data: { action: 'rename', label: 'Pearl' },
          role: 'chosen',
        });

        status().click();
        await harness.settle();
        await harness.fixture.whenStable();

        expect(
          (
            harness.modalCtrl.create.calls.mostRecent().args[0] as {
              componentProps: object;
            }
          ).componentProps,
        ).toEqual({
          title: 'LUNAR',
          deviceId: 'S1',
          label: '',
          placeholder: 'LUNAR',
          asks: false,
        });
        expect(harness.stored().known_bluetooth_devices).toEqual([
          jasmine.objectContaining({
            kind: BluetoothTypes.SCALE,
            id: 'S1',
            type: 'LUNAR',
            label: 'Pearl',
          }),
        ]);
        expect(announce).toHaveBeenCalledWith('Saved: Pearl');
      });

      it('keeps its values in the global settings, as before two scales', async () => {
        await showOne({ known_bluetooth_devices: [known({ type: 'LUNAR' })] }, [
          'ios',
        ]);

        toggle('Stay connected in the background').dispatchEvent(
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

      it('connects it from here with a search of its own, not in the dialog', async () => {
        await showOne();
        await pressKey('Connect');
        expect(
          harness.bluetooth.connectScale.calls.allArgs().map(([id]) => id),
        ).toEqual(['S1']);
        expect(harness.modalCtrl.create.calls.any()).toBeFalse();
      });

      it('stays here once it is forgotten, with the focus on Connect', async () => {
        await showOne();
        harness.modal.onWillDismiss.and.resolveTo({
          data: { action: 'forget' },
          role: 'chosen',
        });

        status().click();
        await harness.settle();
        await harness.fixture.whenStable();
        await until(() => document.activeElement === headKeys()[0]);

        expect(harness.stored().scale_id).toBe('');
        expect(head().name).toBe('Not set up');
        expect(document.activeElement).toBe(headKeys()[0]);
      });

      it('connects it again in the mode chosen while it is connected', async () => {
        await showOne(
          {
            known_bluetooth_devices: [
              known({ type: 'LUNAR', name: 'LUNAR-1' }),
            ],
            bluetooth_scale_acaia_connection_mode: 'V2',
          },
          ['android'],
        );
        TestBed.inject(DeviceState).setScale(new FakeScale('S1'));
        await harness.settle();
        // The former default stands for the one older mode of Android.
        expect(nameOf(item('Acaia connection mode'))).toContain('V1');
        expect(
          harness.element.querySelector('[id="scale.setup.acaiaHeartbeat"]'),
        ).not.toBeNull();

        await harness.choose('Acaia connection mode', 'V3');

        expect(harness.stored().bluetooth_scale_acaia_connection_mode).toBe(
          'V3',
        );
        expect(harness.bluetooth.leaveScale.calls.allArgs()).toEqual([['S1']]);
        expect(
          harness.bluetooth.connectScale.calls.allArgs().map(([id]) => id),
        ).toEqual(['S1']);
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

        item('Separate scale for espresso or filter').click();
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

        item('Separate scale for espresso or filter').click();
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

        expect(headKeys()).toEqual([]);
        const rows = [
          ...harness.element.querySelectorAll<HTMLElement>(
            'ion-item[data-pane-page^="waage-"]',
          ),
        ];
        expect(
          rows.map((row) => row.textContent.replace(/\s+/g, ' ').trim()),
        ).toEqual([
          'Decent Scale S1 · for everything',
          'LUNAR-2 S2 · for Filter connected',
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

      it('leaves the battery to the page of the scale', async () => {
        await show(ScaleDeviceComponent, two);
        const scale = new FakeScale('s2');
        TestBed.inject(DeviceState).setScale(scale);
        scale.reportBattery(80);
        await harness.settle();

        expect(
          scaleRows().map((row) => row.textContent.replace(/\s+/g, ' ').trim()),
        ).toEqual([
          'Decent Scale S1 · for everything',
          'LUNAR-2 S2 · for Filter connected',
        ]);
        expect(rowName(scaleRows()[1])).toBe(
          'LUNAR-2, S2, for Filter, connected',
        );
      });

      it('names the page of a scale after its kind, and after the scale once its head has rolled away', async () => {
        await show(DevicePageComponent, two, { page: 'waage-2' });
        TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
        await harness.settle();

        const title = harness.element.querySelector('app-header .titles h1');
        expect(title.textContent.trim()).toBe('Scale');
        expect(
          [...harness.element.querySelectorAll('.running .in-bar > *')].map(
            (part) => part.textContent.trim(),
          ),
        ).toEqual(['LUNAR-2', 'connected']);
        // Back leads to the list of both and is named after it.
        expect(backName()).toBe('Back to Scales');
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

      const first = () => headKeys()[0];

      function status(): HTMLElement {
        return harness.element.querySelector('[id="scale.setup.status"]');
      }

      /** Opens the sheet of the scale and chooses `data` there, then `then` in a question. */
      async function choose(data: unknown, ...then: unknown[]) {
        harness.modal.onWillDismiss.and.returnValues(
          ...[data, ...then].map((answer) =>
            Promise.resolve(
              answer === undefined
                ? { role: 'cancel' }
                : { data: answer, role: 'chosen' },
            ),
          ),
        );
        status().click();
        await harness.settle();
        await harness.fixture.whenStable();
        await harness.settle();
      }

      function sheets(): Record<string, unknown>[] {
        return harness.modalCtrl.create.calls
          .allArgs()
          .map(
            (args) =>
              (args[0] as { componentProps: Record<string, unknown> })
                .componentProps,
          );
      }

      it('says its state, what it is used for, and connects it now', async () => {
        await showSetup(1);
        expect(head().keys).toEqual(['Connect', 'Switch device']);
        expect(statusLine()).toBe('S2 · not connected');
        expect(nameOf(item('Use for'))).toContain('Filter');
        await pressKey('Connect');
        expect(harness.bluetooth.connectScale.calls.allArgs()).toContain([
          'S2',
          'LUNAR' as never,
        ]);

        TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
        await harness.settle();
        await pressKey('Disconnect');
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
        expect(statusLine()).toBe('S2 · connected');

        scale.reportBattery(80);
        await harness.settle();
        expect(statusLine()).toBe('S2 · Battery 80% · connected');

        scale.reportBattery(0);
        await harness.settle();
        expect(statusLine()).toBe('S2 · Battery 0% · connected');

        TestBed.inject(DeviceState).setScale(null);
        await harness.settle();
        expect(statusLine()).not.toContain('Battery');
      });

      it('says no battery on the page of the scale that is not connected', async () => {
        await showSetup(0);
        const other = new FakeScale('S2');
        TestBed.inject(DeviceState).setScale(other);
        other.reportBattery(80);
        await harness.settle();

        expect(statusLine()).toBe('S1 · not connected');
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
          harness.element.querySelector('app-device-head').textContent,
        ).toContain('Akku 80\u00a0%');
      });

      it('says below the pills that connecting it disconnects the other scale, and gives it to Connect', async () => {
        await showSetup(1);
        const hint = 'Connecting disconnects the other scale.';
        const state = TestBed.inject(DeviceState);
        const told = () => [
          head().below.includes(hint),
          first().getAttribute('aria-description') === hint,
        ];

        expect(told()).toEqual([true, true]);
        state.setScaleSearch({ id: 'S2', state: 'not-found' });
        await harness.settle();
        expect(first().textContent.trim()).toBe('Search again');
        expect(told()).toEqual([true, true]);

        // These connect nothing yet.
        state.setScaleSearch({ id: 'S2', state: 'permission' });
        await harness.settle();
        expect(told()).toEqual([false, false]);

        // Connected, there is nothing to connect.
        state.setScale(new FakeScale('S2'));
        await harness.settle();
        expect(told()).toEqual([false, false]);
      });

      it('keeps the focus on its first button while that connects, finds the scale and lets it go', async () => {
        await showSetup(1);
        const state = TestBed.inject(DeviceState);
        const key = first();
        key.focus();
        const labels: string[] = [];
        for (const change of [
          () => state.setScaleSearch({ id: 'S2', state: 'searching' }),
          () => state.setScale(new FakeScale('S2')),
          () => {
            state.setScale(null);
            state.setScaleSearch(undefined);
          },
          () => state.setScaleSearch({ id: 'S2', state: 'not-found' }),
        ]) {
          change();
          await harness.settle();
          expect(first()).toBe(key);
          expect(document.activeElement).toBe(key);
          labels.push(key.textContent.trim());
        }
        expect(labels).toEqual([
          'Connect',
          'Disconnect',
          'Connect',
          'Search again',
        ]);
      });

      it('says that it let the scale go', async () => {
        await showSetup(1);
        const state = TestBed.inject(DeviceState);
        state.setScale(new FakeScale('S2'));
        harness.bluetooth.leaveScale.and.callFake(() => {
          state.setScale(null);
          return Promise.resolve(true);
        });
        await harness.settle();

        await pressKey('Disconnect');
        expect(announce).toHaveBeenCalledOnceWith('LUNAR-2, not connected');
      });

      it('says nothing of a scale that it could not let go', async () => {
        await showSetup(1);
        TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
        harness.bluetooth.leaveScale.and.resolveTo(false);
        await harness.settle();

        await pressKey('Disconnect');
        expect(harness.showMessage.calls.mostRecent().args[0]).toBe(
          'BLUETOOTH_DISCONNECT_FAILED',
        );
        expect(announce).not.toHaveBeenCalled();
      });

      it('has a red button only where something is to be done, and one at most', async () => {
        await show(ScaleSetupComponent, two, {
          inputs: { index: 1 },
          platforms: ['android'],
          language: 'de',
        });
        const state = TestBed.inject(DeviceState);
        const reds: string[][] = [];
        for (const [search, askable] of [
          [undefined],
          ['searching'],
          ['not-found'],
          ['bluetooth-off'],
          ['permission', true],
          ['permission', false],
          ['connected'],
        ] as const) {
          state.setScale(search === 'connected' ? new FakeScale('S2') : null);
          state.setScaleSearch(search && { id: 'S2', state: search, askable });
          await harness.settle();
          reds.push(head().red);
        }
        expect(reds).toEqual([
          [],
          [],
          ['Erneut suchen'],
          ['Erneut suchen'],
          ['Zugriff erlauben'],
          ['Einstellungen öffnen'],
          [],
        ]);
      });

      it('shows its search, says how it ended and starts no second one meanwhile', async () => {
        await showSetup(1);
        const state = TestBed.inject(DeviceState);

        state.setScaleSearch({ id: 'S2', state: 'searching' });
        await harness.settle();
        expect(statusLine()).toBe('S2 · searching …');
        expect(first().getAttribute('aria-disabled')).toBe('true');
        first().click();
        expect(harness.bluetooth.connectScale.calls.any()).toBeFalse();

        state.setScaleSearch({ id: 'S2', state: 'not-found' });
        await harness.settle();
        expect(statusLine()).toBe('S2 · unreachable');
        expect(head().below).toContain('Device on and nearby?');
        expect(announce).toHaveBeenCalledWith('LUNAR-2, unreachable');
        expect(first().hasAttribute('aria-disabled')).toBeFalse();

        state.setScaleSearch({ id: 'S2', state: 'searching' });
        await harness.settle();
        state.setScaleSearch({ id: 'S2', state: 'permission' });
        await harness.settle();
        expect(statusLine()).toBe('S2 · no access allowed');
        expect(announce.calls.mostRecent().args[0]).toBe(
          'LUNAR-2, no access allowed',
        );

        state.setScaleSearch({ id: 'S2', state: 'searching' });
        await harness.settle();
        state.setScaleSearch({ id: 'S2', state: 'bluetooth-off' });
        await harness.settle();
        expect(statusLine()).toBe('S2 · Bluetooth is off');
      });

      describe('where the search cannot run', () => {
        let phone: FakeBluetoothAccess;
        let openSettings: jasmine.Spy;

        async function showBlocked(
          platform: 'android' | 'ios',
          search: Omit<ScaleSearch, 'id'>,
        ) {
          await show(ScaleSetupComponent, two, {
            inputs: { index: 1 },
            platforms: [platform],
          });
          TestBed.inject(DeviceState).setScaleSearch({ id: 'S2', ...search });
          await harness.settle();
        }

        /** Beside "Switch device", which stays as it is. */
        function offered(): string[] {
          return [...harness.element.querySelectorAll('app-device-head button')]
            .map((each) => each.textContent.trim())
            .filter((text) => text !== 'Switch device');
        }

        async function press(text: string): Promise<void> {
          [
            ...harness.element.querySelectorAll<HTMLElement>(
              'app-device-head button',
            ),
          ]
            .find((each) => each.textContent.trim() === text)
            .click();
          await harness.settle();
        }

        const searches = () => harness.bluetooth.connectScale.calls.count();

        beforeEach(() => {
          phone = new FakeBluetoothAccess();
          openSettings = jasmine.createSpy('openSettings').and.resolveTo(true);
          TestBed.overrideProvider(LocalNetworkAccess, {
            useValue: { openSettings },
          });
        });

        it('offers to search again where Bluetooth is off', async () => {
          await showBlocked('android', { state: 'bluetooth-off' });
          expect(statusLine()).toBe('S2 · Bluetooth is off');
          expect(offered()).toEqual(['Search again']);

          await press('Search again');
          expect(searches()).toBe(1);
        });

        it('offers the settings too on an iPhone, until they do not open', async () => {
          await showBlocked('ios', { state: 'bluetooth-off' });
          expect(statusLine()).toBe('S2 · Bluetooth off or not allowed');
          expect(offered()).toEqual(['Search again', 'Open settings']);

          openSettings.and.resolveTo(false);
          await press('Open settings');
          expect(offered()).toEqual(['Search again']);
          harness.resume.next();
          await harness.settle();
          expect(searches()).toBe(0);
        });

        it('asks for the access and connects the scale once it is allowed', async () => {
          await showBlocked('android', { state: 'permission' });
          Object.assign(harness.bluetooth, phone);
          phone.nearby = false;
          expect(statusLine()).toBe('S2 · no access allowed');
          expect(offered()).toEqual(['Allow access']);

          await press('Allow access');
          expect(phone.asked).toEqual(['nearby']);
          expect(searches()).toBe(0);

          phone.answer = () => (phone.nearby = true);
          await press('Allow access');
          expect(searches()).toBe(1);
        });

        it('leads into the settings after a refusal for good, and searches once on the way back', async () => {
          await showBlocked('android', { state: 'permission' });
          Object.assign(harness.bluetooth, phone);
          phone.nearby = false;
          phone.answer = () => (phone.askable = false);

          await press('Allow access');
          expect(offered()).toEqual(['Open settings']);
          // Back without having allowed it: nothing is asked or searched.
          await press('Open settings');
          harness.resume.next();
          await harness.settle();
          expect(offered()).toEqual(['Open settings']);
          expect(searches()).toBe(0);

          openSettings.and.callFake(() => {
            phone.nearby = true;
            harness.resume.next();
            return Promise.resolve(true);
          });
          await press('Open settings');
          harness.resume.next();
          await harness.settle();
          expect(searches()).toBe(1);
          expect(phone.asked).toEqual(['nearby']);
        });

        it('announces why it still cannot search, after a refusal and with Bluetooth off', async () => {
          await showBlocked('android', { state: 'permission' });
          Object.assign(harness.bluetooth, phone);
          phone.nearby = false;
          announce.calls.reset();

          await press('Allow access');
          expect(announce.calls.allArgs()).toEqual([
            [
              'Access missing. The app needs the permission for Bluetooth and, depending on the Android version, location.',
            ],
          ]);

          announce.calls.reset();
          phone.on = false;
          phone.answer = () => (phone.nearby = true);
          await press('Allow access');
          expect(statusLine()).toBe('S2 · Bluetooth is off');
          expect(announce.calls.allArgs()).toEqual([
            ['Bluetooth is off. Turn Bluetooth on, then search again.'],
          ]);
        });

        it('announces the reason on the way back from the settings only where it changed', async () => {
          await showBlocked('android', {
            state: 'permission',
            askable: false,
          });
          Object.assign(harness.bluetooth, phone);
          phone.nearby = false;
          phone.askable = false;
          announce.calls.reset();

          await press('Open settings');
          harness.resume.next();
          await harness.settle();
          expect(announce).not.toHaveBeenCalled();

          phone.nearby = true;
          phone.on = false;
          await press('Open settings');
          harness.resume.next();
          await harness.settle();
          expect(announce.calls.allArgs()).toEqual([
            ['Bluetooth is off. Turn Bluetooth on, then search again.'],
          ]);
        });

        it('connects nothing when the user only comes back to the app', async () => {
          await showBlocked('android', {
            state: 'permission',
            askable: false,
          });
          Object.assign(harness.bluetooth, phone);

          harness.resume.next();
          await harness.settle();
          expect(searches()).toBe(0);
        });

        it('leaves a search to a brew that began one meanwhile', async () => {
          await showBlocked('android', { state: 'permission' });
          Object.assign(harness.bluetooth, phone);
          phone.nearby = false;
          const state = TestBed.inject(DeviceState);
          phone.answer = () => {
            phone.nearby = true;
            state.setScaleSearch({ id: 'S1', state: 'searching' });
          };

          await press('Allow access');
          expect(searches()).toBe(0);
          expect(state.scaleSearch()?.id).toBe('S1');
        });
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

      it('explains the connection mode below its row, as the page of one scale does', async () => {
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

      it('forgets the scale from its sheet at once, then goes back to the scale page', async () => {
        await show(ScaleSetupComponent, two, {
          inputs: { index: 1 },
          pane: true,
        });
        const pane = TestBed.inject(ProfilePane);
        // From the search of the settings, without the list below it.
        pane.open('waage-2', 'scale.setup.commandDelay');

        await choose({ action: 'forget' });

        // Not connected: no question.
        expect(sheets().length).toBe(1);
        expect(sheets()[0]).toEqual({
          title: 'LUNAR-2',
          deviceId: 'S2',
          label: '',
          placeholder: 'LUNAR-2',
          asks: false,
        });
        expect(
          harness.stored().known_bluetooth_devices.map((each) => each.id),
        ).toEqual(['S1']);
        expect(harness.stored().scale_setups).toEqual([
          { id: 'S1', role: 'all' },
        ] as never);
        expect(pane.target()).toEqual({
          page: 'waage',
          focus: 'scale.addSecond',
        });
        // Back leads to the devices, not to a page for two.
        pane.back();
        expect(pane.target()).toBeUndefined();
        // No scale is connected: the one left connects, as one scale does.
        expect(
          harness.bluetooth.connectScale.calls.allArgs().map((args) => args[0]),
        ).toEqual(['S1']);
        expect(undo.calls.mostRecent().args).toEqual([
          'KNOWN_DEVICES.FORGOTTEN',
          { name: 'LUNAR-2 · S2' },
          { said: undefined },
        ]);
      });

      it('takes the roles of before back on Undo', async () => {
        await show(ScaleSetupComponent, two, {
          inputs: { index: 0 },
          pane: true,
        });
        undo.and.resolveTo(true);

        await choose({ action: 'forget' });
        await harness.settle();

        expect(undo.calls.mostRecent().args[2]).toEqual({
          said: 'Decent Scale · S1 forgotten. LUNAR-2 is now used for: Everything',
        });
        expect(harness.stored().scale_setups).toEqual(
          two.scale_setups as never,
        );
        expect(harness.stored().scale_id).toBe('S1');
        expect(
          harness.stored().known_bluetooth_devices.map((each) => each.id),
        ).toEqual(['S2', 'S1']);
        expect(announceUndone).toHaveBeenCalled();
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
        await choose({ action: 'forget' });
        return navigateBack.calls.mostRecent().args as unknown[];
      }

      it('on a phone goes back to the scale page with focus on the offer of a second scale while the other is left', async () => {
        expect(await forgetOnPhone(two)).toEqual([
          '/home/profile/settings/geraete/waage',
          { queryParams: { focus: 'scale.addSecond' } },
        ]);
      });

      it('does not ask before forgetting a scale that is not connected', async () => {
        // The scale for everything (scale_id) is not connected, the other one is.
        await showSetup(0);
        TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
        await harness.settle();

        await choose(undefined);
        expect(sheets()[0].asks).toBeFalse();
      });

      it('asks before forgetting the connected scale, and keeps it when not answered', async () => {
        await showSetup(1);
        TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
        await harness.settle();

        await choose({ action: 'forget' }, undefined);

        expect(sheets()[0].asks).toBeTrue();
        expect(sheets()[1]).toEqual({
          question: 'LUNAR-2 · S2 will be disconnected and no longer used.',
        });
        expect(harness.stored().known_bluetooth_devices.length).toBe(2);
        expect(harness.bluetooth.leaveScale.calls.any()).toBeFalse();
      });

      it('swaps the roles and offers to undo it', async () => {
        await showSetup(1);
        harness.modal.onWillDismiss.and.resolveTo({
          data: 'all',
          role: 'choose',
        });
        undo.and.resolveTo(true);

        item('Use for').querySelector<HTMLElement>('button').click();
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

        item('Use for').querySelector<HTMLElement>('button').click();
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

        toggle('Stay connected in the background').dispatchEvent(
          new CustomEvent('ionChange', { detail: { checked: true } }),
        );
        await harness.settle();
        expect(harness.stored().scale_setups).toEqual([
          { id: 'S1', role: 'all' },
          { id: 'S2', role: 'filter', stay_connected: true },
        ] as never);
        expect(harness.stored().bluetooth_scale_stay_connected).toBeFalse();

        await pressKey('Switch device');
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

      it('shows the page of the scale that is left where one of two is gone', async () => {
        await show(
          DevicePageComponent,
          { ...two, scale_setups: [{ id: 'S1', role: 'all' }] },
          { page: 'waage-2' },
        );

        expect(head().name).toBe('Decent Scale');
        expect(
          harness.element.querySelector('[id="scale.addSecond"]'),
        ).not.toBeNull();
      });

      it('shows the live weight only for the one of them that is connected', async () => {
        await showSetup(1);
        TestBed.inject(DeviceState).setScale(new FakeScale('S1'));
        await harness.settle();

        expect(liveWeight()).toBeNull();
      });

      it('puts the live weight of the connected scale in a card of its own', async () => {
        await showSetup(0);
        TestBed.inject(DeviceState).setScale(new FakeScale('S1'));
        await harness.settle();

        expect(liveWeight()).not.toBeNull();
      });
    });

    const liveWeight = () =>
      harness.element.querySelector('.bq-section-card > app-live-weight');

    it('offers to connect one while no scale is set up, and says what will stand here', async () => {
      await show(ScaleDeviceComponent);

      expect(head()).toEqual({
        name: 'Not set up',
        details: [],
        word: null,
        hasFullDot: false,
        ground: 'none',
        keys: ['Connect'],
        red: ['Connect'],
        below: [],
      });
      expect(liveWeight().textContent).toContain('When the scale is connected');

      await pressKey('Connect');
      expect(harness.modalCtrl.create.calls.any()).toBeTrue();
      expect(
        harness.element.querySelector('[id="scale.stayConnected"]'),
      ).toBeNull();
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

    it('writes the milliseconds of its timers in the language of the app', async () => {
      await show(
        ScaleDeviceComponent,
        {
          bluetooth_scale_acaia_connection_mode: 'V2',
          bluetooth_command_delay: 1000,
          acaia_heartbeat_command_delay: 1000,
        },
        { platforms: ['ios'], language: 'de' },
      );

      expect(
        [
          ...harness.element.querySelectorAll('app-scale-values .bq-figure'),
        ].map((value) => value.textContent.trim()),
      ).toEqual(['1.000 ms', '1.000 ms']);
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
      expect(reached()).toBe('First drip detected from 0.2\u00a0g');
      expect(announce.calls.allArgs()).toEqual([
        ['First drip detected from 0.2\u00a0g'],
      ]);

      await weigh(0.6);
      await weigh(1.2);
      expect(reached()).toBe('The timer would start now (from 1.0\u00a0g)');
      expect(announce.calls.allArgs()).toEqual([
        ['First drip detected from 0.2\u00a0g'],
        ['The timer would start now (from 1\u00a0g)'],
      ]);
      const marks = [...live.querySelectorAll<HTMLElement>('.mark')];
      expect(marks.length).toBe(2);
      // Placed from the start side, as the fill grows, also right to left.
      expect(marks[0].style.insetInlineStart).not.toBe('');
      expect(marks[0].style.left).toBe('');

      announce.calls.reset();
      (
        [...live.querySelectorAll('button')].find((each) =>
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
      expect(live.querySelector('.legend').textContent).toContain('0,2\u00a0g');
      expect(live.querySelector('.reached').textContent).toContain(
        '0,2\u00a0g',
      );
      expect(announce.calls.mostRecent().args[0]).toContain('0.2\u00a0g');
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
        .querySelector<HTMLElement>('app-live-weight button')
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

    for (const [component, device, name, other] of [
      [
        PressureDeviceComponent,
        { pressure_id: 'P1', pressure_type: 'POPSICLE' },
        'POPSICLE',
        'P1',
      ],
      [
        TemperatureDeviceComponent,
        { temperature_id: 'T1', temperature_type: 'ETI' },
        'ETI',
        'T1',
      ],
      [
        RefractometerDeviceComponent,
        { refractometer_id: 'R1', refractometer_type: 'R2' },
        'R2',
        'R1',
      ],
    ] as [new (...args: never[]) => unknown, object, string, string][]) {
      it(`heads the page of ${name}: not connected, with one button in ink`, async () => {
        await show(component, { ...device });

        expect(head()).toEqual({
          name,
          details: [other],
          word: 'not connected',
          hasFullDot: false,
          ground: 'saved',
          keys: ['Connect'],
          red: [],
          below: [],
        });
      });

      it(`offers to connect a device before ${name} is set up, and has no card for its connection`, async () => {
        await show(component);

        expect(head().name).toBe('Not set up');
        expect(head().red).toEqual(['Connect']);
        expect(headings()).not.toContain('Connection');
      });
    }

    it('says the battery of the connected pressure sensor once it reported it, 0 % too', async () => {
      await show(PressureDeviceComponent, {
        pressure_id: 'P1',
        pressure_type: 'POPSICLE',
      });
      const sensor = new FakePressure('P1');
      TestBed.inject(DeviceState).setPressureDevice(sensor);
      await harness.settle();
      expect(head().ground).toBe('connected');
      expect(head().keys).toEqual(['Disconnect', 'Switch device']);
      expect(statusLine()).toBe('P1 · connected');

      for (const percent of [78, 0]) {
        sensor.reportBattery(percent);
        await harness.settle();
        expect(statusLine()).toBe(`P1 · Battery ${percent}% · connected`);
      }

      TestBed.inject(DeviceState).setPressureDevice(null);
      await harness.settle();
      expect(statusLine()).toBe('P1 · not connected');
    });

    it('keeps the focus on its button as the sensor is let go', async () => {
      await show(PressureDeviceComponent, {
        pressure_id: 'P1',
        pressure_type: 'POPSICLE',
      });
      const state = TestBed.inject(DeviceState);
      state.setPressureDevice(new FakePressure('P1'));
      harness.bluetooth.getPressureDevice.and.returnValue(
        new FakePressure('P1'),
      );
      harness.bluetooth.disconnectPressureDevice.and.callFake(() => {
        state.setPressureDevice(null);
        return Promise.resolve(true);
      });
      await harness.settle();
      const [key] = headKeys();
      key.focus();

      await pressKey('Disconnect');

      expect(harness.bluetooth.disconnectPressureDevice.calls.any()).toBeTrue();
      expect(headKeys()).toEqual([key]);
      expect(document.activeElement).toBe(key);
      expect(key.textContent.trim()).toBe('Connect');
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

      // The page title says what they are; no heading "Bluetooth devices" above the kinds.
      expect(headings()).toEqual(['Scale', 'Refractometer']);
      expect(harness.element.textContent).not.toContain('No devices saved.');
    });

    it('says when no device is saved', async () => {
      await show(KnownDevicesAllComponent);

      expect(harness.element.textContent).toContain('No devices saved.');
      // Where the list stays is said below the button and with it.
      const key = harness.element.querySelector('ion-button');
      const note = harness.element.querySelector('app-button-hint');
      expect(
        key.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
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
    it('shows the page of the route with its title beside Back to the devices', async () => {
      await show(DevicePageComponent, {}, { page: 'drucksensor' });

      const headings = harness.element.querySelectorAll('h1, [role="heading"]');
      expect(headings.length).toBe(1);
      expect(headings[0].closest('app-bar-title')).toBeNull();
      expect(headings[0].closest('.titles')).not.toBeNull();
      expect(headings[0].textContent.trim()).toBe('Pressure sensor');
      expect(backName()).toBe('Back to Devices');
      expect(
        harness.element.querySelector('app-pressure-device'),
      ).not.toBeNull();
    });

    it('leaves Back unnamed where a setting to focus opened the page, as Back returns to where that was', async () => {
      await show(
        DevicePageComponent,
        {},
        { page: 'waage', query: { focus: 'scale.tareOnOpen' } },
      );

      expect(backName()).toBe('Back');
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

  describe('the address of the page of one scale', () => {
    async function open(ids: string[], url: string): Promise<string> {
      const settings = new Settings();
      settings.scale_id = ids[0] ?? '';
      settings.known_bluetooth_devices = ids.map((id) => known({ id }));
      settings.scale_setups = ids.map((id, index) => ({
        id,
        role: index === 0 ? 'all' : 'filter',
      }));
      TestBed.configureTestingModule({
        providers: [
          provideRouter(
            DEVICE_ROUTES.map(({ loadComponent: _, ...route }) => ({
              ...route,
              path: `home/profile/settings/geraete/${route.path}`,
              children: [],
            })),
          ),
          {
            provide: SettingsStore,
            useValue: { settings: signal(settings) },
          },
        ],
      });
      const router = TestBed.inject(Router);
      await router.navigateByUrl(`/home/profile/settings/geraete/${url}`);
      return router.url.replace('/home/profile/settings/geraete/', '');
    }

    it('leads to the scale page with one scale, and still to the setting to focus', async () => {
      expect(await open(['S1'], 'waage-1?focus=scale.setup.commandDelay')).toBe(
        'waage?focus=scale.setup.commandDelay',
      );
    });

    it('leads to the scale page without a scale', async () => {
      expect(await open([], 'waage-2')).toBe('waage');
    });

    it('stays with two scales', async () => {
      expect(await open(['S1', 'S2'], 'waage-2')).toBe('waage-2');
    });
  });
});
