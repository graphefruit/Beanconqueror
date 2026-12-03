import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import es from '../../../assets/i18n/es.json';
import ja from '../../../assets/i18n/ja.json';
import { Settings } from '../../../classes/settings/settings';
import { ISettings } from '../../../interfaces/settings/iSettings';
import {
  normalizeForSearch,
  searchSettings,
  SettingHit,
  Translations,
} from '../settings-search';

function settings(fields: Partial<ISettings> = {}): ISettings {
  return JSON.parse(
    JSON.stringify(Object.assign(new Settings(), fields)),
  ) as ISettings;
}

function hit(hits: readonly SettingHit[], id: string): SettingHit | undefined {
  return hits.find((candidate) => candidate.id === id);
}

describe('settings search', () => {
  // Vibration on, so that its rows are shown and can be hits themselves.
  const defaults = settings({ haptic_feedback_active: true });

  describe('normalizeForSearch', () => {
    it('folds case, accents, ß, full width and katakana', () => {
      expect(normalizeForSearch('Größe Öffnen')).toBe('grosse offnen');
      expect(normalizeForSearch('ＴＡＲＥ')).toBe('tare');
      expect(normalizeForSearch('スケール')).toBe(
        normalizeForSearch('すけーる'),
      );
      expect(normalizeForSearch('ｽｹｰﾙ')).toBe(normalizeForSearch('スケール'));
    });
  });

  it('finds nothing for an empty or blank query', () => {
    expect(searchSettings('', de, en, defaults)).toEqual([]);
    expect(searchSettings('   ', de, en, defaults)).toEqual([]);
  });

  it('finds tare on open by the word the brew form shows ("Tara")', () => {
    const hits = searchSettings('tara', de, en, defaults);
    expect(hit(hits, 'scale.tareOnOpen')?.matchedIn).toContain('search');
    expect(hit(hits, 'scale.tareOnOpen')?.usedEnglishFallback).toBeFalse();
  });

  it('finds the numeric keyboard by "Zahlentastatur"', () => {
    const hits = searchSettings('zahlentastatur', de, en, defaults);
    expect(hits[0]?.id).toBe('brew.numericGrindKeyboard');
  });

  it('finds German settings by their English name, weaker', () => {
    const hits = searchSettings('tare', de, en, defaults);
    const tare = hit(hits, 'scale.tareOnOpen');
    expect(tare?.matchedIn).toContain('enName');
    expect(tare?.score).toBeLessThan(100);
    expect(tare?.usedEnglishFallback).toBeFalse();
  });

  it('weighs the name above the search word, description and group', () => {
    const byName = searchSettings('vibration', de, en, defaults);
    expect(byName[0]?.matchedIn).toEqual(['name']);
    expect(byName[0]?.score).toBe(100);
  });

  it('counts a hit at the start of a word more than one inside it', () => {
    const start = hit(
      searchSettings('tastatur', de, en, defaults),
      'brew.numericGrindKeyboard',
    );
    const inside = hit(
      searchSettings('statur', de, en, defaults),
      'brew.numericGrindKeyboard',
    );
    expect(start?.score).toBeGreaterThan(inside?.score ?? Infinity);
  });

  it('needs every word of the query', () => {
    const hits = searchSettings('waage tarieren', de, en, defaults);
    expect(hit(hits, 'haptic.tare')).toBeDefined();
    expect(hit(hits, 'haptic.brewStarted')).toBeUndefined();
  });

  it('matches a shortened word at the start of a word at half weight', () => {
    const exact = hit(
      searchSettings('tarieren', de, en, defaults),
      'haptic.tare',
    );
    const shortened = hit(
      searchSettings('tarierung', de, en, defaults),
      'haptic.tare',
    );
    expect(exact?.score).toBe(100);
    expect(shortened?.score).toBe(50);
  });

  it('does not shorten words below four characters or in English', () => {
    expect(searchSettings('tax', de, en, defaults)).toEqual([]);
    // "zero" is an English search word only, which is not shortened.
    expect(searchSettings('zeroing', de, en, defaults)).toEqual([]);
  });

  it('searches a language without search words and falls back to English', () => {
    expect((es as Translations).SETTINGS_SEARCH).toBeUndefined();
    const spanish = searchSettings('tarar', es, en, defaults);
    expect(hit(spanish, 'scale.tareOnOpen')?.matchedIn).toContain('name');

    const english = searchSettings('zero', es, en, defaults);
    expect(hit(english, 'scale.tareOnOpen')?.matchedIn).toEqual(['enSearch']);
  });

  it('shows the English name where the translation is missing', () => {
    const partial: Translations = { SMART_SCALE_LOG: 'Registro' };
    const hits = searchSettings('graph colors', partial, en, defaults);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((found) => found.usedEnglishFallback)).toBeTrue();
    const log = hit(
      searchSettings('registro', partial, en, defaults),
      'logs.scale',
    );
    expect(log?.usedEnglishFallback).toBeFalse();
  });

  it('finds Japanese without spaces, in full width and in katakana', () => {
    const hits = searchSettings('ゼロ調整', ja, en, defaults);
    expect(hit(hits, 'scale.tareOnOpen')).toBeDefined();
    const halfWidth = searchSettings('ｽｹｰﾙ', ja, en, defaults);
    expect(hit(halfWidth, 'scale.tareOnOpen')).toBeDefined();
    const fullWidth = searchSettings('ＴＡＲＥ', ja, en, defaults);
    expect(hit(fullWidth, 'scale.tareOnOpen')?.matchedIn).toEqual(['enName']);
  });

  it('leads a hidden row to the switch that shows it and changes nothing', () => {
    const off = settings({ text_to_speech_active: false });
    const before = JSON.stringify(off);
    const hits = searchSettings('whole grams', en, en, off);
    expect(hit(hits, 'speech.wholeGrams')).toBeUndefined();
    expect(hit(hits, 'speech.weight')).toBeUndefined();
    expect(hit(hits, 'speech.active')).toBeDefined();
    expect(JSON.stringify(off)).toBe(before);

    const on = settings({
      text_to_speech_active: true,
      text_to_speech_weight: true,
    });
    expect(
      hit(searchSettings('whole grams', en, en, on), 'speech.wholeGrams'),
    ).toBeDefined();
  });

  it('sorts by score, best first', () => {
    const hits = searchSettings('scale', en, en, defaults);
    const scores = hits.map((found) => found.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('answers 1000 searches in under 200 ms', () => {
    searchSettings('warm', de, en, defaults);
    const queries = ['tara', 'waage', 'export', 'vibration', 'ｽｹｰﾙ'];
    const start = performance.now();
    for (let i = 0; i < 1000; i++) {
      searchSettings(queries[i % queries.length], de, en, defaults);
    }
    expect(performance.now() - start).toBeLessThan(200);
  });
});
