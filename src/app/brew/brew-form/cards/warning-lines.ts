import type { NoteAction } from '../../../../components/brews/note-line/note-line.component';
import type { DeviceWarning } from '../../../../stores/brews/device-warning-rules';
import type { Told } from '../told';

/** What is wrong with devices, as a line of a card with the one key that helps. */
export interface WarningLine {
  readonly text: string;
  readonly more: string;
  readonly actions: readonly NoteAction[];
  /** What its key tells, one after the other. */
  readonly tells: readonly Told[];
}

export function warningLine(warning: DeviceWarning): WarningLine {
  const { text, more = '', key } = warning;
  return { text, more, actions: key ? [key] : [], tells: toldBy(warning) };
}

/** Two sensors that are gone have one key together, and each is tried again. */
function toldBy({ devices, key }: DeviceWarning): Told[] {
  switch (key?.press) {
    case undefined:
      return [];
    case 'tare':
    case 'zeroPressure':
      return [{ do: 'press', action: key.press }];
    default: {
      const { press } = key;
      return devices.map((device) => ({ do: 'device', device, press }));
    }
  }
}
