import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { defineCustomElement as defineButton } from '@ionic/core/components/ion-button.js';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { BluetoothScale } from '../../../../classes/devices/bluetoothDevice';
import { BluetoothTypes, ScaleType } from '../../../../classes/devices/types';
import { IScaleSetup } from '../../../../interfaces/settings/iScaleSetup';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { ScaleSwitch } from '../../../../services/scale-switch.service';
import { DeviceState } from '../../../../stores/devices/device-state';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewScaleRowComponent } from '../brew-scale-row.component';

const E = 'AA:BB:CC:DD:EE:0E';
const F = 'AA:BB:CC:DD:EE:0F';

describe('BrewScaleRowComponent', () => {
  let settings: ReturnType<typeof signal<Record<string, unknown>>>;
  let scaleSwitch: { retry: jasmine.Spy; useOther: jasmine.Spy };
  let announce: jasmine.Spy;
  let deviceState: DeviceState;

  async function render(started = false) {
    const fixture = TestBed.createComponent(BrewScaleRowComponent);
    fixture.componentRef.setInput('started', started);
    await fixture.whenStable();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  function text(element: Element | null): string {
    return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  beforeEach(() => {
    announce = jasmine.createSpy('announce');
    scaleSwitch = {
      retry: jasmine.createSpy('retry'),
      useOther: jasmine.createSpy('useOther'),
    };
    const known = (id: string, name: string) => ({
      kind: BluetoothTypes.SCALE,
      type: ScaleType.LUNAR,
      id,
      name,
      label: '',
      last_connected: 0,
      platform: '' as const,
    });
    settings = signal({
      scale_id: E,
      known_bluetooth_devices: [
        known(E, 'Bookoo Themis'),
        known(F, 'Acaia Pearl S'),
      ],
      scale_setups: [
        { id: E, role: 'espresso' },
        { id: F, role: 'all' },
      ] as IScaleSetup[],
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ScaleSwitch, useValue: scaleSwitch },
        { provide: SettingsStore, useValue: { settings } },
        { provide: Announcer, useValue: { announce } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    deviceState = TestBed.inject(DeviceState);
  });

  it('shows nothing without a search or with one scale', async () => {
    let { element } = await render();
    expect(text(element)).toBe('');

    settings.update((s) => ({ ...s, scale_setups: [{ id: E, role: 'all' }] }));
    deviceState.setScaleSearch({ id: E, state: 'searching' });
    ({ element } = await render());
    expect(text(element)).toBe('');
  });

  function group(element: HTMLElement): HTMLElement | null {
    return element.querySelector<HTMLElement>('[role="group"]');
  }

  it('names the scale of the method while searching, the state above its name, without buttons', async () => {
    deviceState.setScaleSearch({ id: E, state: 'searching' });
    const { element } = await render();

    expect(group(element)?.getAttribute('aria-label')).toBe(
      'Bookoo Themis, Scale for Espresso, searching …',
    );
    // What shows is said once, by the name of the group.
    expect(element.querySelector('.field')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(text(element.querySelector('.field'))).toBe(
      'searching … Bookoo Themis',
    );
    expect(element.querySelectorAll('button').length).toBe(0);
  });

  it('shows no row of its own once the scale is connected, and says so at the end of the search', async () => {
    deviceState.setScaleSearch({ id: F, state: 'searching' });
    const { fixture, element } = await render();
    expect(group(element)).not.toBeNull();

    deviceState.setScale({ device_id: F } as BluetoothScale);
    await fixture.whenStable();

    expect(group(element)).toBeNull();
    expect(text(element)).toBe('');
    expect(announce).toHaveBeenCalledOnceWith('Acaia Pearl S, connected');
  });

  /** Renders a lost scale with the focus on its row, followed by `after`. */
  async function focusedRowBefore(after: string) {
    deviceState.setScaleSearch({ id: F, state: 'not-found' });
    const { fixture, element } = await render();
    const rest = document.createElement('div');
    rest.innerHTML = after;
    element.after(rest);
    group(element)?.focus();
    return { fixture, element, rest };
  }

  async function connect(
    fixture: Awaited<ReturnType<typeof render>>['fixture'],
  ) {
    deviceState.setScale({ device_id: F } as BluetoothScale);
    await fixture.whenStable();
  }

  it('hands the focus on to what follows when its row goes', async () => {
    const { fixture, element, rest } = await focusedRowBefore(
      '<button>Next</button>',
    );

    deviceState.setScaleSearch({ id: F, state: 'searching' });
    await fixture.whenStable();
    expect(document.activeElement).toBe(group(element));
    await connect(fixture);

    expect(document.activeElement).toBe(rest.querySelector('button'));
    rest.remove();
  });

  it('hands the focus on to what appears after the row with the connection, as the buttons of the graph', async () => {
    /** As the graph after the row: its buttons come with the connected scale. */
    @Component({
      selector: 'test-graph',
      changeDetection: ChangeDetectionStrategy.OnPush,
      template: `@if (scaleConnected()) {
        <button type="button">Weight</button>
      }`,
    })
    class GraphComponent {
      protected readonly scaleConnected = inject(DeviceState).scaleConnected;
    }
    @Component({
      changeDetection: ChangeDetectionStrategy.OnPush,
      imports: [BrewScaleRowComponent, GraphComponent],
      template: `<brew-scale-row /><test-graph /><button type="button">
          Time
        </button>`,
    })
    class FormComponent {}

    deviceState.setScaleSearch({ id: F, state: 'not-found' });
    const fixture = TestBed.createComponent(FormComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    group(element)?.focus();

    deviceState.setScaleSearch({ id: F, state: 'searching' });
    await fixture.whenStable();
    deviceState.setScale({ device_id: F } as BluetoothScale);
    await fixture.whenStable();

    expect(document.activeElement?.textContent).toBe('Weight');
  });

  it('skips what is hidden, disabled or out of the tab order, and takes an Ionic button', async () => {
    const { fixture, rest } = await focusedRowBefore(`
      <div style="display:none"><input></div>
      <button disabled>Off</button>
      <span tabindex="-1">Out</span>
      <ion-button>Next</ion-button>`);
    // Ionic keeps the native button in a shadow root that does not delegate focus.
    defineButton();
    const ionButton = rest.querySelector<HTMLElement>('ion-button');
    for (
      let frame = 0;
      frame < 60 && !ionButton.shadowRoot?.querySelector('button');
      frame++
    ) {
      await new Promise(requestAnimationFrame);
    }

    await connect(fixture);

    expect(document.activeElement).toBe(ionButton);
    expect(ionButton.shadowRoot?.activeElement?.tagName).toBe('BUTTON');
    rest.remove();
  });

  it('falls back to the block after the row when nothing after it takes the focus, as in barista mode', async () => {
    const { fixture, rest } = await focusedRowBefore(`
      <div class="graph"><canvas></canvas></div>
      <div style="display:none"><input></div>`);
    // The block after the row is the one that follows its host.
    const graph = rest;

    await connect(fixture);

    expect(document.activeElement).toBe(graph);
    expect(graph.getAttribute('tabindex')).toBe('-1');
    rest.remove();
  });

  it('offers to try again or to use the other scale when not found', async () => {
    deviceState.setScaleSearch({ id: E, state: 'not-found' });
    const { element } = await render();

    const notFound = group(element);
    expect(notFound?.getAttribute('aria-label')).toBe(
      'Bookoo Themis, Scale for Espresso, unreachable',
    );
    const buttons = [...element.querySelectorAll('button')];
    expect(buttons.map((button) => text(button))).toEqual([
      'Try again',
      'Use Acaia Pearl S',
    ]);
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Try again, Bookoo Themis',
      'Use Acaia Pearl S for this brew',
    ]);

    buttons[0].click();
    expect(scaleSwitch.retry).toHaveBeenCalled();
    expect(document.activeElement).toBe(notFound);
    buttons[1].click();
    expect(scaleSwitch.useOther).toHaveBeenCalled();
  });

  it('says why it could not search, and still offers to try again', async () => {
    deviceState.setScaleSearch({ id: E, state: 'bluetooth-off' });
    const { fixture, element } = await render();

    const off =
      'Bluetooth is off or not allowed. Turn it on or allow it in the settings.';
    expect(group(element)?.getAttribute('aria-label')).toContain(
      'Bookoo Themis, Scale for Espresso, unreachable, ' + off,
    );
    expect(text(element.querySelector('.hint'))).toContain(off);
    expect(
      [...element.querySelectorAll('button')].map((button) => text(button)),
    ).toEqual(['Try again', 'Use Acaia Pearl S']);

    deviceState.setScaleSearch({ id: E, state: 'permission' });
    await fixture.whenStable();
    expect(text(element.querySelector('.hint'))).toContain(
      'No access to nearby devices or the location. Allow it in the settings.',
    );
  });

  it('drops both buttons once the brew started', async () => {
    deviceState.setScaleSearch({ id: E, state: 'not-found' });
    const { element } = await render(true);

    expect(element.querySelectorAll('button').length).toBe(0);
    expect(text(element)).toContain('unreachable');
  });

  it('announces only the end of a search', async () => {
    deviceState.setScaleSearch({ id: E, state: 'searching' });
    const { fixture } = await render();
    expect(announce).not.toHaveBeenCalled();

    deviceState.setScaleSearch({ id: E, state: 'not-found' });
    await fixture.whenStable();

    expect(announce).toHaveBeenCalledOnceWith('Bookoo Themis, unreachable');
  });
});
