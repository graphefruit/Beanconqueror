import { provideZonelessChangeDetection, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { IonModalToken } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { LocalNetworkAccess } from '../../../../services/local-network-access.service';
import { MachineLink } from '../../../../services/machine-link.service';
import { lagState } from '../../../../stores/preparations/lag-rules';
import { StopEntry } from '../../../../stores/preparations/machine-rules';
import { MachineAddressSheetComponent } from '../machine-address-sheet.component';
import { MachineDisconnectSheetComponent } from '../machine-disconnect-sheet.component';
import { MachineSearchSheetComponent } from '../machine-search-sheet.component';
import { SHEET_DONE } from '../machine-sheet';
import { MachineStopSheetComponent } from '../machine-stop-sheet.component';
import { MachineTestSheetComponent } from '../machine-test-sheet.component';
import { LagTexts } from '../machine-texts';

function method(): IPreparation {
  const preparation = new Preparation();
  preparation.name = 'Espresso';
  preparation.config.uuid = 'm1';
  preparation.connectedPreparationDevice.type =
    PreparationDeviceType.SANREMO_YOU;
  preparation.connectedPreparationDevice.url = 'http://10.0.0.2';
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

const TEXTS: LagTexts = {
  label: 'Programm 2',
  seconds: '0,85 s',
  title: '0,85 s · lernt noch',
  origin: 'gelernt aus 2 Shots',
  alt: 'Letzte 2 Shots',
  hint: '',
  reset: 'Zurücksetzen auf 0,90 s',
};

describe('machine sheets', () => {
  let dismiss: jasmine.Spy;
  let link: jasmine.SpyObj<MachineLink>;
  let announce: jasmine.Spy;
  let network: Record<'allowed' | 'openSettings', jasmine.Spy>;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    link = jasmine.createSpyObj<MachineLink>('MachineLink', [
      'reachable',
      'readValues',
      'profileCount',
      'lastShotReadable',
    ]);
    announce = jasmine.createSpy('announce');
    network = {
      allowed: jasmine.createSpy('allowed').and.resolveTo(true),
      openSettings: jasmine.createSpy('openSettings').and.resolveTo(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: IonModalToken, useValue: { dismiss } },
        { provide: MachineLink, useValue: link },
        { provide: LocalNetworkAccess, useValue: network },
        { provide: Announcer, useValue: { announce } },
      ],
    });
  });

  function buttonNamed(element: HTMLElement, text: string): HTMLElement {
    return [
      ...element.querySelectorAll<HTMLElement>('button, ion-button'),
    ].find((button) => button.textContent?.trim() === text);
  }

  describe('MachineStopSheetComponent', () => {
    function stop(fields: Partial<StopEntry> = {}, learned = true): StopEntry {
      const misses = learned ? [0.2, -0.3] : [];
      return {
        mode: learned ? 'barista' : 'brew',
        program: 'P2',
        weightParam: 'stopAtWeightP2',
        weight: 40,
        lag: {
          key: 'P2',
          mode: learned ? 'barista' : 'brew',
          param: 'residualLagTimeP2',
          seconds: 0.85,
          reset: 0.9,
          min: 0,
          learned,
          misses,
          summary: lagState(misses, !learned),
        },
        ...fields,
      };
    }

    const lagOf = (seconds: number): StopEntry['lag'] => ({
      ...stop({}, false).lag,
      seconds,
    });

    function render(entry: StopEntry, volume?: number) {
      const fixture = TestBed.createComponent(MachineStopSheetComponent);
      fixture.componentRef.setInput('title', 'Programm 2');
      fixture.componentRef.setInput('mode', 'Barista-Modus');
      fixture.componentRef.setInput('entry', entry);
      fixture.componentRef.setInput('lagTexts', TEXTS);
      fixture.componentRef.setInput('volume', volume);
      fixture.componentRef.setInput('language', 'de');
      fixture.detectChanges();
      return { fixture, element: fixture.nativeElement as HTMLElement };
    }

    const steppers = (element: HTMLElement) => [
      ...element.querySelectorAll<HTMLElement>('app-stepper'),
    ];
    const offHint = (element: HTMLElement) =>
      element.querySelector('.bq-stepper-hint')?.textContent?.trim();

    /** "+" switches it on again, as its name says. */
    function switchWeight(element: HTMLElement, on: boolean) {
      const [weight] = steppers(element);
      (on
        ? [...weight.querySelectorAll('button')].at(-1)
        : weight.querySelector<HTMLButtonElement>('.switch-off')
      ).click();
    }

    it('names program and mode and answers the weight on Save', () => {
      const { fixture, element } = render(stop());

      expect(element.querySelector('.mode')?.textContent).toBe('Barista-Modus');
      const plus = [...element.querySelectorAll('app-stepper button')].at(
        -1,
      ) as HTMLButtonElement;
      plus.click();
      fixture.detectChanges();
      buttonNamed(element, 'SAVE').click();

      expect(dismiss).toHaveBeenCalledWith(
        { weight: 40.5, lag: 0.85 },
        SHEET_DONE,
      );
    });

    it('shows a learned lag as its card and answers a reset', () => {
      const { element } = render(stop());

      expect(element.querySelectorAll('app-stepper').length).toBe(1);
      expect(
        element.querySelector('app-lag-card h3')?.textContent?.trim(),
      ).toBe('MACHINE_STOP.LAG_LEARNED');
      buttonNamed(element, 'Zurücksetzen auf 0,90 s').click();

      expect(dismiss).toHaveBeenCalledWith(
        { weight: 40, lag: 0.9, reset: true },
        SHEET_DONE,
      );
    });

    it('sets the lag of a new brew with a stepper beside its factory value, and nothing moves', () => {
      const { fixture, element } = render(stop({ lag: lagOf(0.9) }, false));
      const buttons = () => element.querySelectorAll('button').length;
      const before = buttons();
      const step = (key: 'minus' | 'plus') => {
        const keys = [...steppers(element)[1].querySelectorAll('button')];
        keys.at(key === 'plus' ? -1 : 0).click();
        fixture.detectChanges();
      };

      expect(element.querySelector('app-lag-card')).toBeNull();
      expect(element.textContent).toContain('MACHINE_STOP.FACTORY_LAG');
      step('plus');
      expect(buttons()).toBe(before);
      step('minus');
      buttonNamed(element, 'SAVE').click();
      expect(dismiss).toHaveBeenCalledWith(
        { weight: 40, lag: 0.9 },
        SHEET_DONE,
      );
    });

    it('switches the stop off with what then happens to the shot', () => {
      const { fixture, element } = render(stop(), 60);

      switchWeight(element, false);
      fixture.detectChanges();

      expect(offHint(element)).toBe('PREPARATION_MACHINE_STOP_OFF_VOLUME');
      expect(steppers(element)[0].classList).toContain('is-off');
      expect(steppers(element).length).toBe(1);
      buttonNamed(element, 'SAVE').click();
      expect(dismiss).toHaveBeenCalledWith(
        { weight: 0, lag: 0.85 },
        SHEET_DONE,
      );
    });

    it('keeps the place of the lag while the stop is switched, and shows no learned one where it was off', () => {
      const learned = render(stop());
      switchWeight(learned.element, false);
      learned.fixture.detectChanges();
      expect(learned.element.querySelector('app-lag-card')).not.toBeNull();

      const off = render(stop({ weight: 0 }));
      expect(off.element.querySelector('app-lag-card')).toBeNull();
      switchWeight(off.element, true);
      off.fixture.detectChanges();
      expect(off.element.querySelector('app-lag-card')).toBeNull();

      const set = render(stop({}, false));
      switchWeight(set.element, false);
      set.fixture.detectChanges();
      expect(steppers(set.element).length).toBe(2);
    });

    it('switches on at a double espresso and says to stop manual by hand', () => {
      const { fixture, element } = render(stop({ program: 'M', weight: 0 }));

      expect(offHint(element)).toBe('PREPARATION_MACHINE_STOP_OFF_HAND');
      switchWeight(element, true);
      fixture.detectChanges();
      buttonNamed(element, 'SAVE').click();

      expect(dismiss).toHaveBeenCalledWith(
        { weight: 36, lag: 0.85 },
        SHEET_DONE,
      );
    });

    it('warns when the programmed volume ends the shot first', () => {
      const { element } = render(stop(), 38);

      expect(element.textContent).toContain('PREPARATION_MACHINE_STOP_VOLUME');
      expect(element.querySelector('.warn')?.textContent).toContain(
        'PREPARATION_MACHINE_STOP_VOLUME_SMALL',
      );
      expect(render(stop(), 45).element.querySelector('.warn')).toBeNull();
    });

    it('says of the lag of a Xenia that only "Brew by weight" counts it', () => {
      const { fixture, element } = render(
        stop({ program: 'single', brewByWeight: false }, false),
      );
      fixture.componentRef.setInput('type', PreparationDeviceType.XENIA);
      fixture.detectChanges();
      expect(steppers(element).length).toBe(2);
      expect(element.textContent).toContain(
        'MACHINE_STOP.LAG_NEEDS_BREW_BY_WEIGHT',
      );
      // The switch for it is on the page, so nothing of it is answered here.
      buttonNamed(element, 'SAVE').click();
      expect(dismiss).toHaveBeenCalledWith(
        { weight: 40, lag: 0.85 },
        SHEET_DONE,
      );
    });

    it('lets a Xenia without the stop run its script', () => {
      const { fixture, element } = render(
        stop({ program: 'single', brewByWeight: true }, false),
      );
      fixture.componentRef.setInput('type', PreparationDeviceType.XENIA);
      switchWeight(element, false);
      fixture.detectChanges();

      expect(offHint(element)).toBe('PREPARATION_MACHINE_STOP_OFF_SCRIPT');
    });

    it('says under the weight of a new brew when it applies', () => {
      const { fixture, element } = render(stop({}, false));
      fixture.componentRef.setInput('startNote', 'Gilt nur, solange …');
      fixture.detectChanges();

      expect(element.querySelector('.note')?.textContent).toBe(
        'Gilt nur, solange …',
      );
    });
  });

  describe('MachineDisconnectSheetComponent', () => {
    it('says what stays over Bluetooth and answers forgetting', () => {
      const fixture = TestBed.createComponent(MachineDisconnectSheetComponent);
      fixture.componentRef.setInput('name', 'Move 2');
      fixture.componentRef.setInput('link', 'bluetooth');
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;

      expect(element.textContent).toContain(
        'PREPARATION_MACHINE_DISCONNECT_KEEPS_ID',
      );
      expect(element.textContent).toContain(
        'PREPARATION_MACHINE_FORGET_HINT_ID',
      );
      buttonNamed(element, 'PREPARATION_MACHINE_FORGET').click();
      expect(dismiss).toHaveBeenCalledWith('forget', SHEET_DONE);
    });

    it('names the address on the Wi-Fi and answers disconnecting', () => {
      const fixture = TestBed.createComponent(MachineDisconnectSheetComponent);
      fixture.componentRef.setInput('name', 'Xenia');
      fixture.componentRef.setInput('link', 'wifi');
      fixture.componentRef.setInput('hasLag', true);
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;

      expect(element.textContent).toContain(
        'PREPARATION_MACHINE_DISCONNECT_KEEPS_ADDRESS',
      );
      expect(element.textContent).toContain(
        'MACHINE_PAGE.FORGET_HINT_KEEPS_LAG',
      );
      buttonNamed(element, 'DISCONNECT').click();
      expect(dismiss).toHaveBeenCalledWith('disconnect', SHEET_DONE);
    });

    it('promises no lag of a machine that has none', () => {
      const fixture = TestBed.createComponent(MachineDisconnectSheetComponent);
      fixture.componentRef.setInput('name', 'Meticulous');
      fixture.componentRef.setInput('link', 'wifi');
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;

      expect(element.querySelectorAll('li')[1].textContent?.trim()).toBe(
        'MACHINE_PAGE.DISCONNECT_KEEPS_ADDRESS_ALONE',
      );
      expect(element.querySelector('.aside')?.textContent?.trim()).toBe(
        'PREPARATION_MACHINE_FORGET_HINT_ADDRESS',
      );
    });
  });

  describe('MachineTestSheetComponent', () => {
    function open(reading: string) {
      const fixture = TestBed.createComponent(MachineTestSheetComponent);
      fixture.componentRef.setInput('preparation', method());
      fixture.componentRef.setInput('name', 'Sanremo YOU');
      fixture.componentRef.setInput('reading', reading);
      fixture.detectChanges();
      return fixture;
    }

    function stepTexts(element: HTMLElement): string[] {
      return [...element.querySelectorAll('li')].map((item) =>
        (item.textContent ?? '').replace(/\s+/g, ' ').trim(),
      );
    }

    it('reads whether the machine answers and what it reports', async () => {
      link.reachable.and.resolveTo('ok');
      link.readValues.and.resolveTo({ pressure: 0, temperature: 93 });
      const fixture = open('values');
      await fixture.componentInstance.run();
      fixture.detectChanges();

      const steps = stepTexts(fixture.nativeElement as HTMLElement);
      expect(steps[0]).toContain('PREPARATION_MACHINE_STEP_DONE');
      expect(steps[1]).toContain('MACHINE_CONNECT.TEST_TEMPERATURE');
      expect(announce).toHaveBeenCalledWith('PREPARATION_MACHINE_TEST_PASSED');
    });

    it('says that the phone keeps the app from the machine', async () => {
      link.reachable.and.resolveTo('blocked');
      const fixture = open('values');
      await fixture.componentInstance.run();
      fixture.detectChanges();

      expect(stepTexts(fixture.nativeElement as HTMLElement)[0]).toContain(
        'LOCAL_NETWORK_REFUSED_TITLE',
      );
      expect(announce).toHaveBeenCalledWith('LOCAL_NETWORK_REFUSED_TITLE');
      expect(link.readValues.calls.any()).toBeFalse();
    });

    it('writes the temperature alone, for an app language with a region, as Traditional Chinese', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('zh_TW', {
        MACHINE_CONNECT: { TEST_TEMPERATURE: '溫度 {{temperature}}' },
      });
      translate.use('zh_TW');
      link.reachable.and.resolveTo('ok');
      link.readValues.and.resolveTo({ pressure: 9.04, temperature: 93.4 });
      const fixture = open('values');
      await fixture.componentInstance.run();
      fixture.detectChanges();

      const [, step] = stepTexts(fixture.nativeElement as HTMLElement);
      expect(step).toContain('溫度 93 °C');
      expect(step).not.toContain('bar');
    });

    it('stops after the first step when the machine does not answer', async () => {
      link.reachable.and.resolveTo('timeout');
      const fixture = open('shot');
      await fixture.componentInstance.run();
      fixture.detectChanges();

      const steps = stepTexts(fixture.nativeElement as HTMLElement);
      expect(steps[0]).toContain('PREPARATION_MACHINE_STEP_FAILED');
      expect(steps[0]).toContain('MACHINE_CONNECT.TEST_ON_AND_SAME_WIFI');
      expect(steps[1]).toContain('PREPARATION_MACHINE_STEP_WAITING');
      expect(link.lastShotReadable.calls.count()).toBe(0);
      expect(announce).toHaveBeenCalledWith(
        'PREPARATION_MACHINE_TEST_FAILED_REACH',
      );
    });

    it('tells when the machine answers but reports nothing', async () => {
      link.reachable.and.resolveTo('ok');
      link.profileCount.and.resolveTo(undefined);
      const fixture = open('profiles');
      await fixture.componentInstance.run();
      fixture.detectChanges();

      expect(stepTexts(fixture.nativeElement as HTMLElement)[1]).toContain(
        'PREPARATION_MACHINE_TEST_NOTHING',
      );
      expect(announce).toHaveBeenCalledWith(
        'PREPARATION_MACHINE_TEST_FAILED_VALUES',
      );
    });

    it('reads the last shot of an import machine', async () => {
      link.reachable.and.resolveTo('ok');
      link.lastShotReadable.and.resolveTo(true);
      const fixture = open('shot');
      await fixture.componentInstance.run();
      fixture.detectChanges();

      expect(stepTexts(fixture.nativeElement as HTMLElement)[1]).toContain(
        'PREPARATION_MACHINE_STEP_DONE',
      );
    });
  });

  describe('MachineAddressSheetComponent', () => {
    function open() {
      const fixture = TestBed.createComponent(MachineAddressSheetComponent);
      fixture.componentRef.setInput('preparation', method());
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;
      const input = element.querySelector('input');
      return { fixture, element, input };
    }

    function type(input: HTMLInputElement, value: string) {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }

    it('takes an address that answers', async () => {
      link.reachable.and.resolveTo('ok');
      const { fixture, element, input } = open();
      expect(input.value).toBe('10.0.0.2');
      type(input, '192.168.178.40');

      buttonNamed(element, 'PREPARATION_MACHINE_CHECK').click();
      await fixture.whenStable();

      expect(link.reachable.calls.mostRecent().args[1].url).toBe(
        'http://192.168.178.40',
      );
      expect(dismiss).toHaveBeenCalledWith('http://192.168.178.40', SHEET_DONE);
    });

    it('leads to the settings without access to the Wi-Fi and checks again', async () => {
      link.reachable.and.returnValues(
        Promise.resolve('blocked'),
        Promise.resolve('ok'),
      );
      const { fixture, element } = open();
      buttonNamed(element, 'PREPARATION_MACHINE_CHECK').click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(element.querySelector('app-machine-problem h3')?.textContent).toBe(
        'LOCAL_NETWORK_REFUSED_TITLE',
      );
      expect(dismiss).not.toHaveBeenCalled();

      buttonNamed(element, 'SCAN_OPEN_SETTINGS').click();
      await fixture.whenStable();

      expect(network.openSettings).toHaveBeenCalledTimes(1);
      expect(dismiss).toHaveBeenCalledWith('http://10.0.0.2', SHEET_DONE);
    });

    it('tells an incomplete address without asking the machine', async () => {
      const { fixture, element, input } = open();
      type(input, '192.168.');

      buttonNamed(element, 'PREPARATION_MACHINE_CHECK').click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(link.reachable.calls.count()).toBe(0);
      expect(element.querySelector('app-machine-problem h3')?.textContent).toBe(
        'PREPARATION_MACHINE_ERROR_ADDRESS_TITLE',
      );
    });

    it('offers to take an address that does not answer', async () => {
      link.reachable.and.resolveTo('timeout');
      const { fixture, element } = open();

      buttonNamed(element, 'PREPARATION_MACHINE_CHECK').click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(
        element.querySelector('app-machine-problem')?.getAttribute('role'),
      ).toBe('alert');
      expect(dismiss).not.toHaveBeenCalled();
      buttonNamed(element, 'PREPARATION_MACHINE_SAVE_ANYWAY').click();
      expect(dismiss).toHaveBeenCalledWith('http://10.0.0.2', SHEET_DONE);
    });

    it('takes no address typed after the check that did not answer', async () => {
      link.reachable.and.resolveTo('timeout');
      const { fixture, element, input } = open();
      buttonNamed(element, 'PREPARATION_MACHINE_CHECK').click();
      await fixture.whenStable();
      fixture.detectChanges();

      type(input, '192.168.');
      fixture.detectChanges();

      expect(
        buttonNamed(element, 'PREPARATION_MACHINE_SAVE_ANYWAY'),
      ).toBeUndefined();
      expect(element.querySelector('app-machine-problem')).toBeNull();
    });
  });

  describe('MachineSearchSheetComponent', () => {
    function open() {
      const preparation = method();
      preparation.connectedPreparationDevice.url = 'http://192.168.1.40';
      const fixture = TestBed.createComponent(MachineSearchSheetComponent);
      fixture.componentRef.setInput('preparation', preparation);
      fixture.detectChanges();
      return { fixture, element: fixture.nativeElement as HTMLElement };
    }

    it('searches only with access to the Wi-Fi, and starts after the settings', async () => {
      const fetched = spyOn(window, 'fetch').and.rejectWith(
        new Error('silent'),
      );
      network.allowed.and.returnValues(
        Promise.resolve(false),
        Promise.resolve(true),
      );
      const { fixture, element } = open();
      for (
        let i = 0;
        i < 50 && !element.querySelector('app-machine-problem');
        i++
      ) {
        await new Promise((resolve) => setTimeout(resolve));
        fixture.detectChanges();
      }
      expect(element.querySelector('app-machine-problem h3')?.textContent).toBe(
        'LOCAL_NETWORK_REFUSED_TITLE',
      );
      expect(fetched).not.toHaveBeenCalled();
      // The address can still be typed.
      expect(element.querySelector('app-machine-address')).not.toBeNull();

      buttonNamed(element, 'SCAN_OPEN_SETTINGS').click();
      for (let i = 0; i < 50 && !fetched.calls.any(); i++) {
        await new Promise((resolve) => setTimeout(resolve));
      }
      expect(fetched).toHaveBeenCalled();
      fixture.destroy();
    });

    it('answers the address of the Sanremo YOU it found in the Wi-Fi', async () => {
      // Only 192.168.1.40 answers, now as "Küche".
      spyOn(window, 'fetch').and.callFake((input) => {
        const url = new URL(
          input instanceof Request ? input.url : input.toString(),
        );
        if (url.hostname !== '192.168.1.40') {
          return Promise.reject(new Error('silent'));
        }
        const answers: Record<string, unknown> = {
          '/api/runtime': {
            status: 1,
            tempBoilerCoffe: 93,
            pumpPress: 0,
            doses: { keyTea: 40 },
          },
          '/api/name': { name: 'Küche' },
          '/api/id': { fwBoard: '12.26', fwDisplay: '1.39' },
        };
        return Promise.resolve(Response.json(answers[url.pathname] ?? {}));
      });
      const { fixture, element } = open();
      for (
        let i = 0;
        i < 200 && !element.querySelector('[name=machine-found]');
        i++
      ) {
        await new Promise((resolve) => setTimeout(resolve));
        await fixture.whenStable();
        fixture.detectChanges();
      }

      buttonNamed(element, 'SANREMO_MACHINE_CONNECT').click();
      expect(dismiss).toHaveBeenCalledWith('http://192.168.1.40', SHEET_DONE);
    });
  });

  describe('sheet heads', () => {
    const heads: [string, Type<unknown>, Record<string, unknown>, string][] = [
      [
        'address',
        MachineAddressSheetComponent,
        { preparation: method() },
        'PREPARATION_MACHINE_ADDRESS',
      ],
      [
        'disconnect',
        MachineDisconnectSheetComponent,
        { name: 'Xenia', link: 'wifi' },
        'PREPARATION_MACHINE_DISCONNECT_TITLE',
      ],
      [
        'search',
        MachineSearchSheetComponent,
        { preparation: method() },
        'SANREMO_MACHINE_FIND',
      ],
      [
        'stop',
        MachineStopSheetComponent,
        {
          title: 'Programm 2',
          mode: 'Barista-Modus',
          entry: {
            mode: 'brew',
            program: 'P2',
            weightParam: 'stopAtWeightP2',
            weight: 40,
            lag: {
              key: 'P2',
              mode: 'brew',
              param: 'residualLagTimeP2',
              seconds: 0.85,
              reset: 0.9,
              min: 0,
              learned: false,
              misses: [],
              summary: lagState([], true),
            },
          },
          lagTexts: TEXTS,
          language: 'de',
        },
        'Programm 2',
      ],
      [
        'test',
        MachineTestSheetComponent,
        { preparation: method(), name: 'Sanremo YOU', reading: 'values' },
        'PREPARATION_MACHINE_TEST_TITLE',
      ],
    ];

    for (const [name, component, inputs, title] of heads) {
      it(`gives the ${name} sheet its title as heading and closes it on ✕ without an answer`, () => {
        spyOn(window, 'fetch').and.rejectWith(new Error('silent'));
        const fixture = TestBed.createComponent(component);
        for (const [key, value] of Object.entries(inputs)) {
          fixture.componentRef.setInput(key, value);
        }
        fixture.detectChanges();
        const element = fixture.nativeElement as HTMLElement;

        expect(element.querySelector('app-sheet-head h1')?.textContent).toBe(
          title,
        );
        element
          .querySelector<HTMLButtonElement>('app-sheet-head button.close')
          .click();
        expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
      });
    }
  });

  it('keeps lagState in step with the sheet texts', () => {
    expect(lagState([0.2, -0.3], false).state).toBe('learning');
  });
});
