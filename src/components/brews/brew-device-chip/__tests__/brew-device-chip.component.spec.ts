import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import type { BrewBrewingPreparationDeviceComponent } from '../../brew-brewing-preparation-device/brew-brewing-preparation-device.component';
import { BrewDeviceChipComponent } from '../brew-device-chip.component';

interface Machine {
  deviceSet: boolean;
  connected: boolean;
  type: PreparationDeviceType;
  turnedOff: boolean;
}

/** Stands in for the device section, whose getters read signals. */
function deviceSection(start: Machine) {
  const machine = signal(start);
  const device = {
    get uiHasAPreparationDeviceSet() {
      return machine().deviceSet;
    },
    get uiPreparationDeviceConnected() {
      return machine().connected;
    },
    get uiPreparationDeviceType() {
      return machine().type;
    },
    get uiPreparationDeviceTurnedOff() {
      return machine().turnedOff;
    },
  } as unknown as BrewBrewingPreparationDeviceComponent;
  return { machine, device };
}

function render(device: BrewBrewingPreparationDeviceComponent | undefined) {
  TestBed.configureTestingModule({
    providers: [provideTranslateService()],
  });
  const fixture = TestBed.createComponent(BrewDeviceChipComponent);
  fixture.componentRef.setInput('device', device);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const chip = () => host.querySelector('ion-chip');
  const icons = () =>
    Array.from(
      host.querySelectorAll<HTMLElement & { name: string }>('ion-icon'),
    ).map((icon) => ({ name: icon.name, margin: icon.style.marginLeft }));
  return { fixture, chip, icons };
}

const machine = (over: Partial<Machine>): Machine => ({
  deviceSet: true,
  connected: true,
  type: PreparationDeviceType.METICULOUS,
  turnedOff: false,
  ...over,
});

describe('BrewDeviceChipComponent', () => {
  it('shows nothing without a device section or without a machine', () => {
    expect(render(undefined).chip()).toBeNull();
    TestBed.resetTestingModule();
    expect(
      render(deviceSection(machine({ deviceSet: false })).device).chip(),
    ).toBeNull();
  });

  it('names a connected machine and shows its logo with a Wi-Fi sign', () => {
    const { chip, icons } = render(deviceSection(machine({})).device);

    expect(chip().getAttribute('aria-label')).toBe(
      'PREPARATION_DEVICE_CONNECTION: CONNECTED',
    );
    expect(chip().classList).toContain('machine-connected');
    expect(icons()).toEqual([
      { name: 'beanconqueror-meticulous-logo', margin: '' },
      { name: 'beanconqueror-wifi', margin: '-10px' },
    ]);
  });

  it('follows the machine being disconnected', () => {
    const { machine: shown, device } = deviceSection(machine({}));
    const { fixture, chip, icons } = render(device);

    shown.set(machine({ connected: false }));
    fixture.detectChanges();

    expect(chip().getAttribute('aria-label')).toBe(
      'PREPARATION_DEVICE_CONNECTION: DISCONNECTED',
    );
    expect(chip().classList).toContain('machine-disconnected');
    expect(chip().classList).not.toContain('machine-connected');
    expect(icons()[1].name).toBe('beanconqueror-no-wifi');
  });

  it('says when a connected Sanremo YOU is switched off', () => {
    const { chip, icons } = render(
      deviceSection(
        machine({ type: PreparationDeviceType.SANREMO_YOU, turnedOff: true }),
      ).device,
    );

    expect(chip().getAttribute('aria-label')).toBe(
      'PREPARATION_DEVICE_CONNECTION: CONNECTED, PREPARATION_DEVICE_TURNED_OFF',
    );
    // Ionic patches textContent of its scoped elements, so the markup is read.
    expect(chip().querySelector('ion-label').innerHTML).toContain(
      'PREPARATION_DEVICE_TURNED_OFF',
    );
    expect(icons()).toEqual([
      { name: 'beanconqueror-sanremo-you-logo', margin: '' },
      { name: 'beanconqueror-wifi', margin: '0px' },
    ]);
  });

  it('leaves the switched-off note out for a disconnected machine', () => {
    const { chip } = render(
      deviceSection(
        machine({
          type: PreparationDeviceType.SANREMO_YOU,
          connected: false,
          turnedOff: true,
        }),
      ).device,
    );

    expect(chip().getAttribute('aria-label')).toBe(
      'PREPARATION_DEVICE_CONNECTION: DISCONNECTED',
    );
    expect(chip().querySelector('ion-label')).toBeNull();
  });

  for (const [type, logo, connected, disconnected] of [
    [
      PreparationDeviceType.MOVE2,
      'beanconqueror-profitec-logo',
      'bluetooth-outline',
      'bluetooth-outline',
    ],
    [
      PreparationDeviceType.GAGGIMATE,
      'beanconqueror-gaggimate-logo',
      'beanconqueror-wifi',
      'beanconqueror-no-wifi',
    ],
    [
      PreparationDeviceType.XENIA,
      'beanconqueror-xenia-logo',
      'beanconqueror-wifi',
      'beanconqueror-no-wifi',
    ],
    [
      PreparationDeviceType.GAGGIUINO,
      'beanconqueror-gaggiuino-logo',
      'beanconqueror-wifi',
      'beanconqueror-no-wifi',
    ],
  ] as const) {
    it(`shows the ${type} logo with its connection sign`, () => {
      const { machine: shown, device } = deviceSection(machine({ type }));
      const { fixture, icons } = render(device);
      expect(icons().map((icon) => icon.name)).toEqual([logo, connected]);

      shown.set(machine({ type, connected: false }));
      fixture.detectChanges();
      expect(icons().map((icon) => icon.name)).toEqual([logo, disconnected]);
    });
  }
});
