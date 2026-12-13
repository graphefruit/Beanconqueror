import { to128bitUUID } from '../util';

// Scales such as Acaia report their characteristics in either form.
describe('to128bitUUID', () => {
  const battery = '00002A19-0000-1000-8000-00805F9B34FB';

  it('writes a Bluetooth UUID of 16 or 32 bits out in full', () => {
    expect(to128bitUUID('2a19')).toBe(battery);
    expect(to128bitUUID('00002a19')).toBe(battery);
  });

  it('takes a full UUID in any case', () => {
    expect(to128bitUUID(battery.toLowerCase())).toBe(battery);
  });

  it('refuses anything else', () => {
    expect(() => to128bitUUID('2a1')).toThrowError('invalid uuid: 2a1');
  });
});
