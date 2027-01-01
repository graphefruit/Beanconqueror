import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { searchBlocked } from '../search-blocked-rules';

/** The text of a key, also of one in a group. */
function textOf(texts: object, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (found, part) => (found as Record<string, unknown> | undefined)?.[part],
      texts,
    );
}

describe('searchBlocked', () => {
  const german = (...asked: Parameters<typeof searchBlocked>) => {
    const { title, text, button, action, settingsToo } = searchBlocked(
      ...asked,
    );
    return [
      ...[title, text, button].map((key) => textOf(de, key)),
      action,
      settingsToo,
    ];
  };
  const ACCESS =
    'Die App braucht die Berechtigung für Bluetooth und, je nach Android-Version, Standort.';

  it('says on Android what is missing and what helps', () => {
    expect(german('bluetooth-off', 'android')).toEqual([
      'Bluetooth ist aus',
      'Schalte Bluetooth ein, dann suche erneut.',
      'Erneut suchen',
      'search',
      false,
    ]);
    expect(german('permission', 'android', true)).toEqual([
      'Zugriff fehlt',
      ACCESS,
      'Zugriff erlauben',
      'ask',
      false,
    ]);
    expect(german('permission', 'android', false)).toEqual([
      'Zugriff fehlt',
      ACCESS,
      'Einstellungen öffnen',
      'settings',
      false,
    ]);
  });

  it('takes a permission for askable when nothing tells', () => {
    expect(searchBlocked('permission', 'android')).toEqual(
      searchBlocked('permission', 'android', true),
    );
  });

  it('says on an iPhone the same for both, as it does not tell them apart', () => {
    for (const reason of ['bluetooth-off', 'permission'] as const) {
      expect(german(reason, 'ios')).toEqual([
        'Bluetooth aus oder nicht erlaubt',
        'Einschalten oder in den Einstellungen erlauben.',
        'Erneut suchen',
        'search',
        true,
      ]);
    }
  });

  it('has a text in German and English for all it says', () => {
    for (const [reason, platform, askable] of [
      ['bluetooth-off', 'android', true],
      ['bluetooth-off', 'ios', true],
      ['permission', 'android', true],
      ['permission', 'android', false],
    ] as const) {
      const { word, title, text, said, button } = searchBlocked(
        reason,
        platform,
        askable,
      );
      for (const key of [word, title, text, said, button]) {
        expect(textOf(de, key)).toEqual(jasmine.any(String));
        expect(textOf(en, key)).toEqual(jasmine.any(String));
      }
    }
  });
});
