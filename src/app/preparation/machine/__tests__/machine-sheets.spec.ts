import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { IonModalToken } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { MachineLink } from '../../../../services/machine-link.service';
import { lagState } from '../../../../stores/preparations/lag-rules';
import { MachineAddressSheetComponent } from '../machine-address-sheet.component';
import { MachineDisconnectSheetComponent } from '../machine-disconnect-sheet.component';
import { MachineLagSheetComponent } from '../machine-lag-sheet.component';
import { MachineSearchSheetComponent } from '../machine-search-sheet.component';
import { SHEET_DONE } from '../machine-sheet';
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
  title: 'Nachlauf 0,85 s · lernt noch',
  origin: 'gelernt aus 2 Shots',
  alt: 'Letzte 2 Shots',
  hint: '',
  reset: 'Zurücksetzen auf 0,90 s',
};

describe('machine sheets', () => {
  let dismiss: jasmine.Spy;
  let link: jasmine.SpyObj<MachineLink>;
  let announce: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    link = jasmine.createSpyObj<MachineLink>('MachineLink', [
      'reachable',
      'readValues',
      'profileCount',
      'lastShotReadable',
    ]);
    announce = jasmine.createSpy('announce');
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        { provide: IonModalToken, useValue: { dismiss } },
        { provide: MachineLink, useValue: link },
        { provide: Announcer, useValue: { announce } },
      ],
    });
  });

  function buttonNamed(element: HTMLElement, text: string): HTMLButtonElement {
    return [...element.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === text,
    );
  }

  describe('MachineLagSheetComponent', () => {
    it('shows a learned lag as its card and answers a reset', () => {
      const fixture = TestBed.createComponent(MachineLagSheetComponent);
      fixture.componentRef.setInput('texts', TEXTS);
      fixture.componentRef.setInput('misses', [0.2, -0.3]);
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;

      expect(element.querySelector('[role=heading]')?.textContent).toBe(
        'Programm 2',
      );
      expect(element.querySelector('app-stepper')).toBeNull();
      buttonNamed(element, 'Zurücksetzen auf 0,90 s').click();

      expect(dismiss).toHaveBeenCalledWith('reset', SHEET_DONE);
    });

    it('sets a lag by hand with a stepper and answers it on Save', () => {
      const fixture = TestBed.createComponent(MachineLagSheetComponent);
      fixture.componentRef.setInput('texts', TEXTS);
      fixture.componentRef.setInput('stepper', true);
      fixture.componentRef.setInput('seconds', 0.85);
      fixture.componentRef.setInput('min', 0.1);
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;

      expect(element.querySelector('app-lag-card')).toBeNull();
      const plus = [...element.querySelectorAll('app-stepper button')].at(
        -1,
      ) as HTMLButtonElement;
      plus.click();
      fixture.detectChanges();
      buttonNamed(element, 'SAVE').click();

      expect(dismiss).toHaveBeenCalledWith({ set: 0.9 }, SHEET_DONE);
    });

    it('closes without an answer', () => {
      const fixture = TestBed.createComponent(MachineLagSheetComponent);
      fixture.componentRef.setInput('texts', TEXTS);
      fixture.detectChanges();
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLElement>('ion-buttons ion-button')
        .click();

      expect(dismiss).toHaveBeenCalledWith(undefined, 'cancel');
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
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;

      expect(element.textContent).toContain(
        'PREPARATION_MACHINE_DISCONNECT_KEEPS_ADDRESS',
      );
      buttonNamed(element, 'DISCONNECT').click();
      expect(dismiss).toHaveBeenCalledWith('disconnect', SHEET_DONE);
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
      expect(steps[1]).toContain('PREPARATION_MACHINE_TEST_VALUES_SHOWN');
      expect(announce).toHaveBeenCalledWith('PREPARATION_MACHINE_TEST_PASSED');
    });

    it('stops after the first step when the machine does not answer', async () => {
      link.reachable.and.resolveTo('timeout');
      const fixture = open('shot');
      await fixture.componentInstance.run();
      fixture.detectChanges();

      const steps = stepTexts(fixture.nativeElement as HTMLElement);
      expect(steps[0]).toContain('PREPARATION_MACHINE_STEP_FAILED');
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
      expect(input.value).toBe('http://10.0.0.2');
      type(input, '192.168.178.40');

      buttonNamed(element, 'PREPARATION_MACHINE_CHECK').click();
      await fixture.whenStable();

      expect(link.reachable.calls.mostRecent().args[1].url).toBe(
        'http://192.168.178.40',
      );
      expect(dismiss).toHaveBeenCalledWith('http://192.168.178.40', SHEET_DONE);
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
      expect(element.querySelector('[role=heading]')?.textContent).toBe(
        'SANREMO_MACHINE_FIND',
      );
      for (
        let i = 0;
        i < 200 && !element.querySelector('[name=sanremo-found]');
        i++
      ) {
        await new Promise((resolve) => setTimeout(resolve));
        await fixture.whenStable();
        fixture.detectChanges();
      }

      buttonNamed(element, 'SANREMO_MACHINE_CONNECT').click();
      expect(dismiss).toHaveBeenCalledWith('http://192.168.1.40', SHEET_DONE);
    });

    it('closes without an answer', () => {
      spyOn(window, 'fetch').and.rejectWith(new Error('silent'));
      const { element } = open();
      element.querySelector<HTMLElement>('ion-header ion-button').click();
      expect(dismiss).toHaveBeenCalledWith(undefined, 'cancel');
    });
  });

  it('keeps lagState in step with the sheet texts', () => {
    expect(lagState([0.2, -0.3], false).state).toBe('learning');
  });
});
