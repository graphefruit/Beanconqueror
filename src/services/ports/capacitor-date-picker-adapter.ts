import type {
  DatetimePickerPlugin,
  ErrorCode,
} from '@capawesome-team/capacitor-datetime-picker';

import { messageOf, type PortResult } from './port-result';
import type { DatePick, ValuePickerPort } from './value-picker-port';

/** The part of @capawesome-team/capacitor-datetime-picker the app uses. */
export type DatePickerPlugin = Pick<DatetimePickerPlugin, 'present'>;

/**
 * The plugin reads and writes its values in the time zone of the device, also with its default
 * format, which ends in "Z". A format without a zone says so, and `Date` reads it the same way.
 */
const LOCAL_FORMAT = "yyyy-MM-dd'T'HH:mm:ss";

function localText(date: Date): string {
  const shifted = date.getTime() - date.getTimezoneOffset() * 60_000;
  return new Date(shifted).toISOString().slice(0, 'yyyy-MM-ddTHH:mm:ss'.length);
}

/** Closed by its button, by a tap beside it, or by Android when e.g. the text size changes. */
const CLOSED: readonly unknown[] = [
  'canceled',
  'dismissed',
] satisfies `${ErrorCode}`[];

/** VALUE_PICKER_PORT over the date picker plugin: the only code that calls it. */
export class CapacitorDatePickerAdapter implements ValuePickerPort {
  constructor(
    private readonly plugin: DatePickerPlugin,
    /** The translated text of a key, for the buttons. */
    private readonly text: (key: string) => string,
    /** Whether the app is dark, which may differ from the device. */
    private readonly dark: () => boolean,
  ) {}

  public async pickDate(start: Date): Promise<PortResult<DatePick>> {
    try {
      const { value } = await this.plugin.present({
        mode: 'date',
        format: LOCAL_FORMAT,
        // Without a value the picker opens on today.
        value: Number.isNaN(start.getTime()) ? undefined : localText(start),
        doneButtonText: this.text('CHOOSE'),
        cancelButtonText: this.text('CANCEL'),
        theme: this.dark() ? 'dark' : 'light',
      });
      return { ok: true, value: { kind: 'chosen', date: new Date(value) } };
    } catch (error) {
      return CLOSED.includes((error as { code?: unknown } | undefined)?.code)
        ? { ok: true, value: { kind: 'cancelled' } }
        : { ok: false, error: messageOf(error) };
    }
  }
}
