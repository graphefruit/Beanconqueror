import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { valuePickerPortContract } from '../../../test-utils/contracts/value-picker-port.contract';
import { ThemeService } from '../../theme/theme.service';
import {
  CapacitorDatePickerAdapter,
  DatePickerPlugin,
} from '../capacitor-date-picker-adapter';
import type { PortResult } from '../port-result';
import {
  DatePick,
  pickedDateValue,
  VALUE_PICKER_PORT,
} from '../value-picker-port';

type PresentOptions = Parameters<DatePickerPlugin['present']>[0];

/** The local wall clock time of a date, as the plugin formats it on the device. */
function deviceText(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}` +
    `T${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`
  );
}

/** The plugin as it answers on a device. */
class PickerStub implements DatePickerPlugin {
  /** The value handed back, or the error thrown. */
  public answer: { value: string } | { error: unknown } = { value: '' };
  public options: PresentOptions;

  public present(options: PresentOptions): Promise<{ value: string }> {
    this.options = options;
    return 'error' in this.answer
      ? // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- plugins also fail with plain text
        Promise.reject(this.answer.error)
      : Promise.resolve(this.answer);
  }
}

function rejection(code: string): Error {
  return Object.assign(new Error(`The picker was ${code}.`), { code });
}

function adapterOf(
  picker: PickerStub,
  dark = false,
): CapacitorDatePickerAdapter {
  return new CapacitorDatePickerAdapter(
    picker,
    (key) => `t:${key}`,
    () => dark,
  );
}

valuePickerPortContract('CapacitorDatePickerAdapter', () => {
  const picker = new PickerStub();
  return {
    port: adapterOf(picker),
    answer: (answer) => {
      if ('error' in answer) {
        picker.answer = { error: new Error(answer.error) };
      } else if (answer.value.kind === 'chosen') {
        picker.answer = { value: deviceText(answer.value.date) };
      } else {
        picker.answer = { error: rejection('canceled') };
      }
    },
    lastStart: () =>
      picker.options?.value ? new Date(picker.options.value) : undefined,
  };
});

describe('CapacitorDatePickerAdapter', () => {
  let picker: PickerStub;

  beforeEach(() => {
    picker = new PickerStub();
  });

  it('opens a date picker with translated buttons', async () => {
    await adapterOf(picker).pickDate(new Date(0));

    expect(picker.options).toEqual(
      jasmine.objectContaining({
        mode: 'date',
        doneButtonText: 't:CHOOSE',
        cancelButtonText: 't:CANCEL',
      }),
    );
  });

  it('follows the theme of the app, not of the device', async () => {
    await adapterOf(picker, true).pickDate(new Date(0));
    expect(picker.options?.theme).toBe('dark');

    await adapterOf(picker, false).pickDate(new Date(0));
    expect(picker.options?.theme).toBe('light');
  });

  for (const [when, date] of [
    ['just after midnight', new Date(2026, 6, 15, 0, 10)],
    ['just before midnight', new Date(2026, 0, 15, 23, 50)],
  ] as const) {
    it(`speaks the time of the device, so a date ${when} keeps its day`, async () => {
      picker.answer = { value: deviceText(date) };

      const picked = await adapterOf(picker).pickDate(date);

      expect(picker.options?.value).toBe(deviceText(date));
      // Without a zone: the plugin would take a "Z" for plain text.
      expect(picker.options?.format).toBe("yyyy-MM-dd'T'HH:mm:ss");
      expect(picked).toEqual({ ok: true, value: { kind: 'chosen', date } });
    });
  }

  it('opens on today for a stored date that cannot be read', async () => {
    picker.answer = { value: '2026-11-20T10:00:00' };

    const picked = await adapterOf(picker).pickDate(new Date('unreadable'));

    expect(picker.options?.value).toBeUndefined();
    expect(picked.ok).toBeTrue();
  });

  it('leaves the date when Android closes the picker by itself', async () => {
    picker.answer = { error: rejection('dismissed') };

    expect(await adapterOf(picker).pickDate(new Date(0))).toEqual({
      ok: true,
      value: { kind: 'cancelled' },
    });
  });

  it('passes on a plugin failure given as text', async () => {
    picker.answer = { error: 'Activity destroyed' };

    expect(await adapterOf(picker).pickDate(new Date(0))).toEqual({
      ok: false,
      error: 'Activity destroyed',
    });
  });
});

describe('VALUE_PICKER_PORT', () => {
  it('asks for the texts and the theme when it opens, and fails without a device', async () => {
    const instant = jasmine.createSpy('instant').and.returnValue('text');
    const dark = jasmine.createSpy('dark').and.returnValue(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: TranslateService, useValue: { instant } },
        { provide: ThemeService, useValue: { dark } },
      ],
    });
    const port = TestBed.inject(VALUE_PICKER_PORT);
    expect(instant).not.toHaveBeenCalled();
    expect(dark).not.toHaveBeenCalled();

    const picked = await port.pickDate(new Date(0));

    expect(picked.ok).toBeFalse();
    expect(instant).toHaveBeenCalledWith('CHOOSE');
    expect(dark).toHaveBeenCalled();
  });
});

describe('pickedDateValue', () => {
  const DATE = new Date('2026-11-20T00:00:00.000Z');
  const cases: [string, PortResult<DatePick>, string | undefined][] = [
    [
      'a chosen date',
      { ok: true, value: { kind: 'chosen', date: DATE } },
      '2026-11-20T00:00:00.000Z',
    ],
    ['a cancelled pick', { ok: true, value: { kind: 'cancelled' } }, undefined],
    ['a failed pick', { ok: false, error: 'Activity destroyed' }, undefined],
  ];

  for (const [name, pick, value] of cases) {
    it(`stores ${String(value)} for ${name}`, () => {
      expect(pickedDateValue(pick)).toBe(value);
    });
  }
});
