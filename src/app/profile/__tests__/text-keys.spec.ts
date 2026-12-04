import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { STATE_KEYS } from '../data/import-sheet.component';
import { MACHINE_TYPE_KEYS } from '../devices/devices';

function text(dict: unknown, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (value, part) => (value as Record<string, unknown> | undefined)?.[part],
      dict,
    );
}

describe('texts the hub looks up by a table', () => {
  it('has every step state and machine type in English and German', () => {
    for (const key of [
      ...Object.values(STATE_KEYS),
      ...Object.values(MACHINE_TYPE_KEYS),
    ]) {
      expect(typeof text(en, key))
        .withContext(`en ${key}`)
        .toBe('string');
      expect(typeof text(de, key))
        .withContext(`de ${key}`)
        .toBe('string');
    }
  });
});
