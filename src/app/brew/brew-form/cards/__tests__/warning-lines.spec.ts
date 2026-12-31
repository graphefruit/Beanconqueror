import type { DeviceKey } from '../../../../../stores/brews/device-text';
import type { DeviceWarning } from '../../../../../stores/brews/device-warning-rules';
import { warningLine } from '../warning-lines';

const keyFor = (press: DeviceKey['press']): DeviceKey => ({
  press,
  text: 'Try again',
  said: 'Try again, Pressure sensor',
});
const NO_SENSOR: DeviceWarning = {
  devices: ['pressureSensor'],
  text: 'Pressure sensor not connected',
};

describe('warningLine', () => {
  it('says what is wrong and what that means, and has no key of its own', () => {
    const scale: DeviceWarning = {
      devices: ['scale'],
      text: 'Scale not connected',
      more: 'Without a scale the app does not stop.',
    };
    expect(warningLine(scale)).toEqual({
      text: 'Scale not connected',
      more: 'Without a scale the app does not stop.',
      actions: [],
      tells: [],
    });
    expect(warningLine(NO_SENSOR).more).toBe('');
  });

  it('has the one key that helps, which tells its device', () => {
    const key = keyFor('again');
    const line = warningLine({ ...NO_SENSOR, key });
    expect(line.actions).toEqual([key]);
    expect(line.tells).toEqual([
      { do: 'device', device: 'pressureSensor', press: 'again' },
    ]);
  });

  it('tries each device again of which it speaks', () => {
    const { tells } = warningLine({
      ...NO_SENSOR,
      devices: ['pressureSensor', 'thermometer'],
      key: keyFor('again'),
    });
    expect(tells).toEqual([
      { do: 'device', device: 'pressureSensor', press: 'again' },
      { do: 'device', device: 'thermometer', press: 'again' },
    ]);
  });

  it('leaves to the brew what that does itself', () => {
    const tellsOf = (press: DeviceKey['press']) =>
      warningLine({ ...NO_SENSOR, key: keyFor(press) }).tells;
    expect(tellsOf('tare')).toEqual([{ do: 'press', action: 'tare' }]);
    expect(tellsOf('zeroPressure')).toEqual([
      { do: 'press', action: 'zeroPressure' },
    ]);
  });
});
