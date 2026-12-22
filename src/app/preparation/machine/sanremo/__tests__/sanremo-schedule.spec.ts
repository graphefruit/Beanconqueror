import '../../../../sanremo/__tests__/load-first';

import { signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';

import { defineCustomElement as defineItem } from '@ionic/core/components/ion-item.js';
import { defineCustomElement as defineLabel } from '@ionic/core/components/ion-label.js';

import { TranslateService } from '@ngx-translate/core';

import {
  SanremoApiError,
  SanremoApiErrorCode,
  SanremoScheduler,
  SanremoSchedulerSlot,
} from '../../../../../classes/preparationDevice/sanremo/sanremo-api';
import { SanremoMachines } from '../../../../../stores/sanremo/sanremo-machines.service';
import {
  dismissed,
  inModal,
  SanremoTestBed,
  setUpSanremo,
  textOf,
} from '../../../../../test-utils/sanremo-testing';
import { SR_APPLY } from '../../../../sanremo/sr-sheet';
import { SanremoSchedulePage } from '../sanremo-schedule.page';
import {
  SanremoSetpointWrite,
  SanremoTempRow,
  SanremoTempSheetComponent,
} from '../sanremo-temp-sheet.component';
import { SanremoWindowSheetComponent } from '../sanremo-window-sheet.component';

const WEEKDAYS: SanremoSchedulerSlot = {
  onHour: 6,
  onMinute: 45,
  offHour: 9,
  offMinute: 30,
  days: 31,
  after: 'eco',
};

async function render<T>(component: Type<T>, inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(component);
  inModal(fixture.nativeElement as HTMLElement);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

function button(element: HTMLElement, text: string): HTMLElement {
  return [
    ...element.querySelectorAll<HTMLElement>('ion-button, button, ion-item'),
  ].find((each) => textOf(each).includes(text));
}

async function settle(fixture: {
  whenStable(): Promise<unknown>;
  detectChanges(): void;
}) {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('Sanremo YOU machine sheets and schedule', () => {
  let bed: SanremoTestBed;

  beforeEach(() => {
    dismissed.calls.reset();
  });

  describe('heads', () => {
    beforeEach(() => {
      bed = setUpSanremo();
    });

    const heads: [string, Type<unknown>, Record<string, unknown>, string][] = [
      [
        'temperatures',
        SanremoTempSheetComponent,
        { rows: [], values: {}, write: () => Promise.resolve() },
        'Temperatures and steam',
      ],
      [
        'window',
        SanremoWindowSheetComponent,
        { slot: 2, window: WEEKDAYS },
        'Time window 2',
      ],
    ];

    for (const [name, component, inputs, title] of heads) {
      it(`gives the ${name} sheet its title as heading and closes it on ✕ without an answer`, async () => {
        const { element } = await render(component, inputs);

        expect(textOf(element.querySelector('app-sheet-head h1'))).toBe(title);
        expect(element.querySelector('ion-header')).toBeNull();
        element
          .querySelector<HTMLButtonElement>('app-sheet-head button.close')
          .click();
        expect(dismissed.calls.allArgs()).toEqual([[undefined, 'cancel']]);
      });
    }
  });

  describe('temperatures', () => {
    const celsius = {
      min: 80,
      max: 110,
      step: 0.1,
      unit: '°C',
      unitName: 'degrees',
      format: (value: number) => `${value.toFixed(1)} °C`,
    };
    const rows: SanremoTempRow[] = [
      { key: 'coffee', label: 'Coffee boiler', line: '80–110 °C', ...celsius },
      { key: 'group', label: 'Group', line: '80–110 °C', ...celsius },
      {
        key: 'steam',
        label: 'Steam pressure',
        line: 'Boiler 133 °C',
        ...celsius,
        min: 0.5,
        max: 2.5,
        unit: 'bar',
      },
    ];
    const values = { coffee: 93, group: 92, steam: 1.5 };
    const readBack = (value: number) =>
      Promise.resolve({ status: 'fulfilled' as const, value });
    const readFailed = (code: SanremoApiErrorCode) =>
      Promise.resolve({
        status: 'rejected' as const,
        reason: new SanremoApiError(code),
      });

    beforeEach(() => {
      bed = setUpSanremo();
    });

    it('closes when every changed value was taken and read back', async () => {
      const write = jasmine
        .createSpy('write')
        .and.callFake((_key: string, value: number) => readBack(value));
      const { element, fixture } = await render(SanremoTempSheetComponent, {
        rows,
        values,
        write: write as SanremoSetpointWrite,
      });
      expect(textOf(element)).toContain('Temperatures and steam');
      expect(element.querySelectorAll('app-stepper').length).toBe(3);

      button(element, 'Apply').click();
      await settle(fixture);
      expect(write).not.toHaveBeenCalled();
      expect(dismissed).toHaveBeenCalled();
    });

    it('stays open and says which value the machine refused or holds otherwise', async () => {
      const write = jasmine
        .createSpy('write')
        .and.callFake((key: string) =>
          key === 'coffee'
            ? Promise.reject(new SanremoApiError('REJECTED'))
            : readBack(91.5),
        );
      const { element, fixture } = await render(SanremoTempSheetComponent, {
        rows,
        values,
        write: write as SanremoSetpointWrite,
      });
      const component = fixture.componentInstance as unknown as {
        pick(key: string, value: number): void;
      };
      component.pick('coffee', 95);
      component.pick('group', 93);
      fixture.detectChanges();

      button(element, 'Apply').click();
      await settle(fixture);

      expect(write.calls.allArgs()).toEqual([
        ['coffee', 95],
        ['group', 93],
      ]);
      const outcomes = element.querySelectorAll('.outcome');
      expect(textOf(outcomes[0])).toBe('Rejected by the machine');
      expect(outcomes[0].getAttribute('role')).toBe('alert');
      expect(textOf(outcomes[1])).toBe(
        'Accepted, but the machine now holds 91.5 °C',
      );
      expect(dismissed).not.toHaveBeenCalled();

      // The next Apply starts from what the machine holds now.
      write.calls.reset();
      component.pick('group', 91.5);
      button(element, 'Apply').click();
      await settle(fixture);
      expect(write.calls.allArgs()).toEqual([['coffee', 95]]);
    });

    it('says a value was taken although the machine does not read it back', async () => {
      const write = jasmine
        .createSpy('write')
        .and.callFake((key: string, value: number) =>
          key === 'group' ? readFailed('REJECTED') : readBack(value),
        );
      const { element, fixture } = await render(SanremoTempSheetComponent, {
        rows,
        values,
        write: write as SanremoSetpointWrite,
      });
      const component = fixture.componentInstance as unknown as {
        pick(key: string, value: number): void;
      };
      component.pick('group', 93);
      component.pick('steam', 1.2);
      fixture.detectChanges();

      button(element, 'Apply').click();
      await settle(fixture);

      const outcomes = element.querySelectorAll('.outcome');
      expect(textOf(outcomes[0])).toBe(
        'Accepted, but the machine does not report the value back',
      );
      expect(outcomes[0].classList).not.toContain('refused');
      expect(textOf(outcomes[1])).toBe('Accepted · now 1.2 °C');
      expect(dismissed).not.toHaveBeenCalled();
    });

    it('says honestly when reading a value back failed over the connection', async () => {
      const write = jasmine
        .createSpy('write')
        .and.callFake(() => readFailed('UNREACHABLE'));
      const { element, fixture } = await render(SanremoTempSheetComponent, {
        rows,
        values,
        write: write as SanremoSetpointWrite,
      });
      (
        fixture.componentInstance as unknown as {
          pick(key: string, value: number): void;
        }
      ).pick('group', 93);
      fixture.detectChanges();

      button(element, 'Apply').click();
      await settle(fixture);

      const outcome = element.querySelector('.outcome');
      expect(textOf(outcome)).toBe(
        'Accepted, but reading it back failed – check the connection',
      );
      expect(outcome.classList).toContain('refused');
      expect(outcome.getAttribute('role')).toBe('alert');
      expect(dismissed).not.toHaveBeenCalled();
    });

    it('names an error of the connection', async () => {
      const write = jasmine
        .createSpy('write')
        .and.rejectWith(new SanremoApiError('UNREACHABLE'));
      const { element, fixture } = await render(SanremoTempSheetComponent, {
        rows,
        values,
        write: write as SanremoSetpointWrite,
      });
      (
        fixture.componentInstance as unknown as {
          pick(key: string, value: number | null): void;
        }
      ).pick('steam', 1.2);
      button(element, 'Apply').click();
      await settle(fixture);

      expect(textOf(element.querySelector('.outcome'))).toContain(
        'could not be reached',
      );
    });
  });

  describe('a window', () => {
    beforeEach(() => {
      bed = setUpSanremo();
    });

    it('shows the window to edit and offers no delete', async () => {
      const { element, fixture } = await render(SanremoWindowSheetComponent, {
        slot: 2,
        window: WEEKDAYS,
      });

      expect(textOf(element)).toContain('Time window 2');
      expect(
        element.querySelector<HTMLIonDatetimeElement>('ion-datetime').value,
      ).toBe('06:45');
      const days = element.querySelectorAll<HTMLButtonElement>('.day');
      expect([...days].map((day) => day.getAttribute('aria-pressed'))).toEqual([
        'true',
        'true',
        'true',
        'true',
        'true',
        'false',
        'false',
      ]);
      expect(days[0].getAttribute('aria-label')).toBe('Monday');
      expect(days[0].disabled).toBeFalse();
      // How the machine reads a cleared window is not confirmed yet.
      expect(button(element, 'Delete')).toBeUndefined();
      expect(textOf(element)).not.toContain('set them on the machine');

      days[5].click();
      days[0].click();
      element.querySelectorAll('ion-datetime')[1].dispatchEvent(
        new CustomEvent('ionChange', {
          detail: { value: '2026-12-11T10:15:00' },
        }),
      );
      fixture.detectChanges();

      button(element, 'Save').click();
      expect(dismissed).toHaveBeenCalledWith(
        { ...WEEKDAYS, offHour: 10, offMinute: 15, days: 30 + 32 },
        SR_APPLY,
      );
    });

    it('shows the times in the app language, not in the system language', async () => {
      TestBed.inject(TranslateService).use('de');
      const { element, fixture } = await render(SanremoWindowSheetComponent, {
        slot: 1,
        window: WEEKDAYS,
      });

      expect(element.querySelector('input[type=time]')).toBeNull();
      const times = [
        ...element.querySelectorAll<HTMLIonDatetimeElement>('ion-datetime'),
      ];
      expect(times.map((time) => [time.presentation, time.locale])).toEqual([
        ['time', 'de'],
        ['time', 'de'],
      ]);
      const shown = () =>
        textOf(
          element
            .querySelector('ion-datetime-button')
            .shadowRoot?.querySelector('#time-button') ?? null,
        );
      for (let i = 0; i < 20 && !shown(); i++) {
        await settle(fixture);
      }
      expect(shown()).toBe('06:45');
    });

    it('names the days for an app language with a region, as Traditional Chinese', async () => {
      TestBed.inject(TranslateService).use('zh_TW');
      const { element } = await render(SanremoWindowSheetComponent, {
        slot: 1,
        window: WEEKDAYS,
      });

      expect(element.querySelector('.day')?.getAttribute('aria-label')).toBe(
        '星期一',
      );
    });

    it('asks for a day before it saves', async () => {
      const { element, fixture } = await render(SanremoWindowSheetComponent, {
        slot: 3,
        window: { ...WEEKDAYS, days: 1 },
      });
      element.querySelector<HTMLButtonElement>('.day').click();
      fixture.detectChanges();

      expect(textOf(element)).toContain('Choose at least one day.');
      expect(
        button(element, 'Save').hasAttribute('disabled') ||
          (button(element, 'Save') as HTMLIonButtonElement).disabled,
      ).toBeTrue();
    });
  });

  describe('the schedule page', () => {
    const SATURDAY: SanremoSchedulerSlot = {
      ...WEEKDAYS,
      days: 96,
      after: 'off',
    };
    let scheduler: ReturnType<typeof signal<SanremoScheduler | undefined>>;
    let device: {
      setSchedulerEnabled: jasmine.Spy;
      setSchedulerSlot: jasmine.Spy;
    };
    let readScheduler: jasmine.Spy;
    /** What the machine holds; each read hands it out. */
    let held: (SanremoSchedulerSlot | null)[];
    let calls: string[];
    let machineThere: boolean;

    beforeEach(() => {
      held = [WEEKDAYS, null, SATURDAY, null, null, null];
      calls = [];
      scheduler = signal<SanremoScheduler | undefined>(undefined);
      device = {
        setSchedulerEnabled: jasmine.createSpy('on').and.resolveTo(),
        setSchedulerSlot: jasmine
          .createSpy('slot')
          .and.callFake((slot: number, value: SanremoSchedulerSlot) => {
            calls.push('write');
            held[slot - 1] = value;
            return Promise.resolve();
          }),
      };
      readScheduler = jasmine.createSpy('readScheduler').and.callFake(() => {
        calls.push('read');
        scheduler.set({ enabled: true, slots: [...held] });
        return Promise.resolve();
      });
      machineThere = true;
      bed = setUpSanremo([
        {
          provide: SanremoMachines,
          useValue: {
            use: () =>
              machineThere ? { scheduler, readScheduler, device } : undefined,
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: new Map([['uuid', 'm1']]) } },
        },
      ]);
    });

    async function page() {
      const fixture = TestBed.createComponent(SanremoSchedulePage);
      fixture.detectChanges();
      await settle(fixture);
      return { fixture, element: fixture.nativeElement as HTMLElement };
    }

    /**
     * The row "add a window" once ion-item drew itself again for its label:
     * each drawing sets aria-disabled from its own state.
     */
    async function addRow(element: HTMLElement) {
      defineItem();
      defineLabel();
      const add = element.querySelector<HTMLElement>('.sr-add');
      while (!add.classList.contains('item-label')) {
        await new Promise(requestAnimationFrame);
      }
      return add;
    }

    function rowTexts(element: HTMLElement): string[] {
      return [...element.querySelectorAll('ion-item[detail]')].map((row) =>
        textOf(row),
      );
    }

    /** Opens the window of the row and saves what is given. */
    async function save(
      shown: Awaited<ReturnType<typeof page>>,
      row: number,
      value: SanremoSchedulerSlot,
    ) {
      bed.modals.results.push({ data: value, role: SR_APPLY });
      shown.element
        .querySelectorAll<HTMLElement>('ion-item[detail]')
        [row].click();
      await settle(shown.fixture);
      shown.fixture.detectChanges();
    }

    it('lists the windows of the machine with their days and what follows', async () => {
      const { element } = await page();

      expect(textOf(element.querySelector('h1'))).toBe('Schedule');
      expect(rowTexts(element)).toEqual([
        'Mo–Fr · 06:45–09:30then Eco',
        'Sa, Su · 06:45–09:30then off',
      ]);
      expect((await addRow(element)).hasAttribute('aria-disabled')).toBeFalse();
      expect(textOf(element)).not.toContain('set them on the machine');
    });

    it('switches the scheduler and reads it back, and sets the switch back on an error', async () => {
      const { element, fixture } = await page();
      const toggle = element.querySelector('ion-toggle');

      toggle.dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: false } }),
      );
      await settle(fixture);
      expect(device.setSchedulerEnabled).toHaveBeenCalledOnceWith(false);
      expect(readScheduler).toHaveBeenCalledTimes(2);

      device.setSchedulerEnabled.and.rejectWith(
        new SanremoApiError('REJECTED'),
      );
      toggle.checked = false;
      toggle.dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: false } }),
      );
      await settle(fixture);
      expect(bed.toast.showInfoToast).toHaveBeenCalledWith(
        'PREPARATION_DEVICE.SANREMO_YOU_ERROR.REJECTED',
      );
      expect(toggle.checked).toBeTrue();
    });

    it('keeps what the machine took when only reading it back fails', async () => {
      const shown = await page();
      const toggle = shown.element.querySelector('ion-toggle');
      const unread = () => {
        readScheduler.and.rejectWith(new SanremoApiError('UNREACHABLE'));
        return Promise.resolve();
      };
      const unconfirmed =
        'Sent to the machine, but it could not be read back. What is shown may be out of date.';
      device.setSchedulerEnabled.and.callFake(unread);

      toggle.checked = false;
      toggle.dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: false } }),
      );
      await settle(shown.fixture);
      expect(bed.toast.showInfoToast).toHaveBeenCalledOnceWith(
        unconfirmed,
        false,
      );
      expect(toggle.checked).toBeFalse();

      bed.toast.showInfoToast.calls.reset();
      readScheduler.and.callFake(() => {
        scheduler.set({ enabled: false, slots: [...held] });
        return Promise.resolve();
      });
      device.setSchedulerSlot.and.callFake(unread);
      await save(shown, 0, { ...WEEKDAYS, onHour: 7 });
      expect(bed.toast.showInfoToast).toHaveBeenCalledOnceWith(
        unconfirmed,
        false,
      );
    });

    it('opens no window while a write is on its way, so no edit is dropped', async () => {
      const shown = await page();
      let finish: () => void;
      device.setSchedulerSlot.and.returnValue(
        new Promise<void>((resolve) => (finish = resolve)),
      );

      await save(shown, 0, { ...WEEKDAYS, onHour: 7 });
      const rows = shown.element.querySelectorAll<HTMLIonItemElement>(
        'ion-item[detail], .sr-add',
      );
      expect([...rows].map((row) => row.disabled)).toEqual([true, true, true]);
      bed.modals.results.push({ data: SATURDAY, role: SR_APPLY });
      rows[1].click();
      shown.element.querySelector<HTMLElement>('.sr-add').click();
      await settle(shown.fixture);
      expect(bed.modals.create).toHaveBeenCalledTimes(1);

      finish();
      await settle(shown.fixture);
      expect(
        shown.element.querySelector<HTMLIonItemElement>('ion-item[detail]')
          .disabled,
      ).toBeFalse();
      expect(device.setSchedulerSlot).toHaveBeenCalledTimes(1);
    });

    it('reads before it writes only the window saved, reads it back and says it was taken', async () => {
      const shown = await page();
      calls = [];
      const saved = { ...WEEKDAYS, onHour: 7 };

      await save(shown, 0, saved);

      expect(bed.modals.propsOf(SanremoWindowSheetComponent)).toEqual({
        slot: 1,
        window: WEEKDAYS,
      });
      expect(calls).toEqual(['read', 'write', 'read']);
      expect(device.setSchedulerSlot).toHaveBeenCalledOnceWith(1, saved);
      expect(bed.toast.showInfoToast).toHaveBeenCalledOnceWith(
        'Time window saved in the machine',
        false,
      );
      expect(rowTexts(shown.element)[0]).toBe('Mo–Fr · 07:45–09:30then Eco');
    });

    it('says so when the machine holds Standby and Off the other way round, and shows what it holds', async () => {
      const shown = await page();
      device.setSchedulerSlot.and.callFake(
        (slot: number, value: SanremoSchedulerSlot) => {
          held[slot - 1] = {
            ...value,
            after: value.after === 'eco' ? 'off' : 'eco',
          };
          return Promise.resolve();
        },
      );

      await save(shown, 0, { ...WEEKDAYS, onHour: 7 });

      expect(bed.toast.showInfoToast).toHaveBeenCalledOnceWith(
        'The machine took the time window, but goes to “Off” afterwards. The list shows what it holds.',
        false,
      );
      expect(rowTexts(shown.element)[0]).toBe('Mo–Fr · 07:45–09:30then off');
    });

    it('says so when the machine holds another window than the one sent', async () => {
      const shown = await page();
      device.setSchedulerSlot.and.callFake((slot: number) => {
        held[slot - 1] = { ...WEEKDAYS, onHour: 8 };
        return Promise.resolve();
      });

      await save(shown, 0, { ...WEEKDAYS, onHour: 7 });

      expect(bed.toast.showInfoToast).toHaveBeenCalledOnceWith(
        'The machine holds another time window than the one sent. The list shows what it holds.',
        false,
      );
      expect(rowTexts(shown.element)[0]).toBe('Mo–Fr · 08:45–09:30then Eco');
    });

    it('writes nothing over a window changed on the machine meanwhile', async () => {
      const shown = await page();
      held[0] = { ...WEEKDAYS, offHour: 10 };

      await save(shown, 0, { ...WEEKDAYS, onHour: 7 });

      expect(device.setSchedulerSlot).not.toHaveBeenCalled();
      expect(bed.toast.showInfoToast).toHaveBeenCalledOnceWith(
        'This time window was changed on the machine meanwhile, so nothing was written. The list shows what it holds now.',
        false,
      );
      expect(rowTexts(shown.element)[0]).toBe('Mo–Fr · 06:45–10:30then Eco');
    });

    it('says when the machine refused the window or a shot runs, and shows what it holds', async () => {
      const shown = await page();
      device.setSchedulerSlot.and.rejectWith(new SanremoApiError('REJECTED'));

      await save(shown, 1, { ...SATURDAY, onHour: 8 });

      expect(bed.toast.showInfoToast).toHaveBeenCalledOnceWith(
        'PREPARATION_DEVICE.SANREMO_YOU_ERROR.REJECTED',
      );
      expect(rowTexts(shown.element)[1]).toBe('Sa, Su · 06:45–09:30then off');

      device.setSchedulerSlot.and.rejectWith(new SanremoApiError('BREWING'));
      await save(shown, 1, { ...SATURDAY, onHour: 8 });
      expect(bed.toast.showInfoToast).toHaveBeenCalledWith(
        'PREPARATION_DEVICE.SANREMO_YOU_ERROR.BREWING',
      );
    });

    it('adds a window in the first free slot while it is still free', async () => {
      const { element, fixture } = await page();
      // A free slot may read as a window without days.
      held[1] = { ...WEEKDAYS, days: 0 };
      bed.modals.results.push({ data: WEEKDAYS, role: SR_APPLY });

      (await addRow(element)).click();
      await settle(fixture);

      expect(bed.modals.propsOf(SanremoWindowSheetComponent).slot).toBe(2);
      expect(device.setSchedulerSlot).toHaveBeenCalledOnceWith(2, WEEKDAYS);

      held[3] = SATURDAY;
      bed.modals.results.push({ data: WEEKDAYS, role: SR_APPLY });
      element.querySelector<HTMLElement>('.sr-add').click();
      await settle(fixture);
      expect(bed.modals.propsOf(SanremoWindowSheetComponent).slot).toBe(4);
      expect(device.setSchedulerSlot).toHaveBeenCalledTimes(1);
    });

    it('says why there is nothing to show', async () => {
      readScheduler.and.rejectWith(new SanremoApiError('UNREACHABLE'));
      let shown = await page();
      expect(textOf(shown.element)).toContain('could not be reached');

      machineThere = false;
      shown = await page();
      expect(textOf(shown.element)).toContain('could not be reached');
    });

    it('goes back', async () => {
      const { element } = await page();
      element
        .querySelector<HTMLButtonElement>('app-sr-page-head .back')
        .click();
      expect(bed.nav.back).toHaveBeenCalled();
    });
  });
});
