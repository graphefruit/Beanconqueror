import '../../../../sanremo/__tests__/load-first';

import { signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';

import { defineCustomElement as defineItem } from '@ionic/core/components/ion-item.js';
import { defineCustomElement as defineLabel } from '@ionic/core/components/ion-label.js';

import {
  SanremoApiError,
  SanremoApiErrorCode,
  SanremoScheduler,
  SanremoSchedulerSlot,
} from '../../../../../classes/preparationDevice/sanremo/sanremo-api';
import {
  dismissed,
  inModal,
  SanremoTestBed,
  setUpSanremo,
  textOf,
} from '../../../../../test-utils/sanremo-testing';
import { SanremoMachines } from '../../../../sanremo/sanremo-machines.service';
import { SR_APPLY, SR_DELETE } from '../../../../sanremo/sr-sheet';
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

    it('shows the window and only explains while writing is locked', async () => {
      const { element } = await render(SanremoWindowSheetComponent, {
        slot: 1,
        window: WEEKDAYS,
      });

      expect(textOf(element)).toContain('Time window 1');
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
      expect(days[0].disabled).toBeTrue();
      expect(
        element.querySelector<HTMLInputElement>('input[type=time]').value,
      ).toBe('06:45');
      expect(element.querySelector('ion-footer')).toBeNull();
      expect(textOf(element)).toContain('Until then, set them on the machine');
    });

    it('saves the window edited, and deletes', async () => {
      const { element, fixture } = await render(SanremoWindowSheetComponent, {
        slot: 2,
        window: WEEKDAYS,
        writable: true,
      });
      const days = element.querySelectorAll<HTMLButtonElement>('.day');
      days[5].click();
      days[0].click();
      const off =
        element.querySelectorAll<HTMLInputElement>('input[type=time]')[1];
      off.value = '10:15';
      off.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      button(element, 'Save').click();
      expect(dismissed).toHaveBeenCalledWith(
        { ...WEEKDAYS, offHour: 10, offMinute: 15, days: 30 + 32 },
        SR_APPLY,
      );

      button(element, 'Delete').click();
      expect(dismissed).toHaveBeenCalledWith(undefined, SR_DELETE);
    });

    it('asks for a day before it saves', async () => {
      const { element, fixture } = await render(SanremoWindowSheetComponent, {
        slot: 3,
        window: { ...WEEKDAYS, days: 1 },
        writable: true,
        isNew: true,
      });
      element.querySelector<HTMLButtonElement>('.day').click();
      fixture.detectChanges();

      expect(textOf(element)).toContain('Choose at least one day.');
      expect(button(element, 'Delete')).toBeUndefined();
      expect(
        button(element, 'Save').hasAttribute('disabled') ||
          (button(element, 'Save') as HTMLIonButtonElement).disabled,
      ).toBeTrue();
    });
  });

  describe('the schedule page', () => {
    let scheduler: ReturnType<typeof signal<SanremoScheduler | undefined>>;
    let device: {
      setSchedulerEnabled: jasmine.Spy;
      setSchedulerSlot: jasmine.Spy;
    };
    let readScheduler: jasmine.Spy;
    let machineThere: boolean;

    beforeEach(() => {
      scheduler = signal<SanremoScheduler | undefined>(undefined);
      device = {
        setSchedulerEnabled: jasmine.createSpy('on').and.resolveTo(),
        setSchedulerSlot: jasmine.createSpy('slot').and.resolveTo(),
      };
      readScheduler = jasmine.createSpy('readScheduler').and.callFake(() => {
        scheduler.set({
          enabled: true,
          slots: [
            WEEKDAYS,
            null,
            { ...WEEKDAYS, days: 96, after: 'off' },
            null,
            null,
            null,
          ],
        });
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

    async function page(writable = false) {
      const fixture = TestBed.createComponent(SanremoSchedulePage);
      fixture.componentRef.setInput('writable', writable);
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

    it('lists the windows of the machine with their days and what follows', async () => {
      const { element } = await page();

      expect(textOf(element.querySelector('h1'))).toBe('Schedule');
      const rows = [...element.querySelectorAll('ion-item[detail]')];
      expect(rows.map((row) => textOf(row))).toEqual([
        'Mo–Fr · 06:45–09:30then Eco',
        'Sa, Su · 06:45–09:30then off',
      ]);
      expect((await addRow(element)).getAttribute('aria-disabled')).toBe(
        'true',
      );
      expect(textOf(element)).toContain('Until then, set them on the machine');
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

    it('opens a window and writes what was saved', async () => {
      const { element, fixture } = await page(true);
      const saved = { ...WEEKDAYS, onHour: 7 };
      bed.modals.results.push({ data: saved, role: SR_APPLY });

      element.querySelector<HTMLElement>('ion-item[detail]').click();
      await settle(fixture);

      expect(bed.modals.propsOf(SanremoWindowSheetComponent)).toEqual({
        slot: 1,
        window: WEEKDAYS,
        isNew: false,
        writable: true,
      });
      expect(device.setSchedulerSlot).toHaveBeenCalledOnceWith(1, saved);
    });

    it('deletes a window by clearing its days and offers to take it back', async () => {
      const { element, fixture } = await page(true);
      bed.toast.showUndoToast.and.resolveTo(true);
      bed.modals.results.push({ role: SR_DELETE });

      element.querySelectorAll<HTMLElement>('ion-item[detail]')[1].click();
      await settle(fixture);

      const window = { ...WEEKDAYS, days: 96, after: 'off' };
      expect(device.setSchedulerSlot.calls.allArgs()).toEqual([
        [3, { ...window, days: 0 }],
        [3, window],
      ]);
    });

    it('adds a window in the first free slot', async () => {
      const { element, fixture } = await page(true);
      bed.modals.results.push({ data: WEEKDAYS, role: SR_APPLY });
      const add = await addRow(element);
      expect(add.hasAttribute('aria-disabled')).toBeFalse();

      add.click();
      await settle(fixture);

      expect(bed.modals.propsOf(SanremoWindowSheetComponent).isNew).toBeTrue();
      expect(device.setSchedulerSlot).toHaveBeenCalledOnceWith(2, WEEKDAYS);
    });

    it('adds nothing while writing is locked', async () => {
      const { element, fixture } = await page();
      element.querySelector<HTMLElement>('.sr-add').click();
      await settle(fixture);

      expect(bed.modals.created.length).toBe(0);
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
