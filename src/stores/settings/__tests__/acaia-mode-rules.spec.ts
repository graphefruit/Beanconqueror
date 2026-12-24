import fr from '../../../assets/i18n/fr.json';
import {
  acaiaModeOptions,
  effectiveAcaiaMode,
  isAcaiaOpenMode,
} from '../acaia-mode-rules';
import { settingEntry } from '../settings-registry';
import { translated } from '../settings-search';

describe('Acaia connection modes', () => {
  it('recognises the open protocol mode', () => {
    expect(isAcaiaOpenMode('V3')).toBeTrue();
    expect(isAcaiaOpenMode('V2')).toBeFalse();
    expect(isAcaiaOpenMode('V1')).toBeFalse();
    expect(isAcaiaOpenMode(undefined)).toBeFalse();
  });

  it('offers all three modes on iOS, and open plus old mode on Android', () => {
    expect(acaiaModeOptions(true).map((o) => o.value)).toEqual([
      'V3',
      'V2',
      'V1',
    ]);
    expect(acaiaModeOptions(false).map((o) => o.value)).toEqual(['V3', 'V1']);
  });

  it('shows no text of before in a language that still called the previous mode the new one', () => {
    const previous = acaiaModeOptions(true).find(({ value }) => value === 'V2');
    const hint = settingEntry('scale.acaiaConnectionMode')?.descKey;

    expect(translated(fr, previous.label) ?? '').not.toContain('Nouveau');
    expect(translated(fr, hint) ?? '').not.toContain('V1');
  });

  it('maps the stored previous mode to the old mode on Android and keeps every iOS choice', () => {
    expect(effectiveAcaiaMode('V3', false)).toBe('V3');
    expect(effectiveAcaiaMode('V2', false)).toBe('V1');
    expect(effectiveAcaiaMode('V1', false)).toBe('V1');
    expect(effectiveAcaiaMode(undefined, false)).toBe('V3');

    expect(effectiveAcaiaMode('V3', true)).toBe('V3');
    expect(effectiveAcaiaMode('V2', true)).toBe('V2');
    expect(effectiveAcaiaMode('V1', true)).toBe('V1');
    expect(effectiveAcaiaMode(undefined, true)).toBe('V3');
  });
});
