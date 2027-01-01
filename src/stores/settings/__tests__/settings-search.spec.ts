import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import es from '../../../assets/i18n/es.json';
import ja from '../../../assets/i18n/ja.json';
import { BluetoothTypes, ScaleType } from '../../../classes/devices/types';
import { Settings } from '../../../classes/settings/settings';
import { ISettings } from '../../../interfaces/settings/iSettings';
import {
  fieldPatch,
  fieldValue,
  hitGroups,
  markHits,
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
    it('finds the way to connect a grinder beside the settings', () => {
      for (const [query, dict] of [
        ['mühle verbinden', de],
        ['Bluetooth Mühle', de],
        ['Bookoo Motto 80', de],
        ['connect grinder', en],
      ] as const) {
        const hits = searchSettings(query, dict, en, defaults);
        expect(hits[0]?.id).withContext(query).toBe('mills.connect');
        const [group] = hitGroups(hits, dict, en, defaults);
        expect(group.labelKey).toBe('PROFILE_GROUP_EQUIPMENT');
        expect(group.rows[0].toggle).toBeUndefined();
      }
      const [group] = hitGroups(
        searchSettings('mühle verbinden', de, en, defaults),
        de,
        en,
        defaults,
      );
      expect([group.rows[0].label, group.rows[0].path]).toEqual([
        'Mühlen',
        'Ausrüstung › Mühlen',
      ]);
    });

    it('folds case, accents, ß, full width and katakana', () => {
      expect(normalizeForSearch('Größe Öffnen')).toBe('grosse offnen');
      expect(normalizeForSearch('ＴＡＲＥ')).toBe('tare');
      expect(normalizeForSearch('スケール')).toBe(
        normalizeForSearch('すけーる'),
      );
      expect(normalizeForSearch('ｽｹｰﾙ')).toBe(normalizeForSearch('スケール'));
    });

    it('leaves out the places where a long word may be hyphenated', () => {
      expect(normalizeForSearch('Sprech\u00adgeschwindigkeit')).toBe(
        'sprechgeschwindigkeit',
      );
      expect(markHits('Sprech\u00adgeschwindigkeit', 'sprechge')).toEqual([
        { text: 'Sprech\u00adge', hit: true },
        { text: 'schwindigkeit', hit: false },
      ]);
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

  it('finds nothing for the anomaly values, whose filter is gone', () => {
    expect(searchSettings('anomalie', de, en, defaults)).toEqual([]);
    expect(searchSettings('anomaly', en, en, defaults)).toEqual([]);
  });

  it('finds the archived waters, or the section that shows them', () => {
    const on = settings({ show_water_section: true });
    expect(
      searchSettings('archivierter wasser', de, en, on).map(({ id }) => id),
    ).toEqual(['archive.waters']);
    expect(
      searchSettings('archivierter wasser', de, en, defaults).map(
        ({ id }) => id,
      ),
    ).toEqual(['sections.water']);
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
    const partial: Translations = {
      SETTINGS_ROW: { BLUETOOTH_LOG: 'Registro' },
    };
    const hits = searchSettings('graph colors', partial, en, defaults);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((found) => found.usedEnglishFallback)).toBeTrue();
    const log = hit(
      searchSettings('registro', partial, en, defaults),
      'logs.bluetooth',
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

  it('finds no row the device cannot show', () => {
    const on = settings({ text_to_speech_active: true });
    const everywhere = searchSettings('speech', en, en, on);
    expect(hit(everywhere, 'speech.active')).toBeDefined();

    const web = searchSettings('speech', en, en, on, new Set());
    expect(hit(web, 'speech.active')).toBeUndefined();
    expect(hit(web, 'speech.pitch')).toBeUndefined();

    const phone = searchSettings('speech', en, en, on, new Set(['speech']));
    expect(hit(phone, 'speech.active')).toBeDefined();
    expect(hit(phone, 'speech.pitch')).toBeUndefined();
  });

  it('finds a value of the scale only where a page shows it', () => {
    const scale = (type: string) => ({
      kind: 'SCALE',
      type,
      id: 'S1',
      name: 'S1',
      label: '',
      last_connected: 0,
      platform: '' as const,
    });
    const heartbeat = (fields: Partial<ISettings>) =>
      hit(
        searchSettings('heartbeat', en, en, settings(fields)),
        'scale.acaiaHeartbeat',
      );
    const mode = (
      fields: Partial<ISettings>,
      capabilities = new Set<string>(),
    ) =>
      hit(
        searchSettings(
          'acaia connection mode',
          en,
          en,
          settings(fields),
          capabilities as never,
        ),
        'scale.acaiaConnectionMode',
      );

    // The connection mode is offered on every platform; heartbeat only in legacy modes.
    expect(mode({})).toBeDefined();
    expect(heartbeat({})).toBeUndefined();
    expect(
      heartbeat({ bluetooth_scale_acaia_connection_mode: 'V1' }),
    ).toBeDefined();
    expect(
      heartbeat({
        scale_id: 'S1',
        bluetooth_scale_acaia_connection_mode: 'V2',
        known_bluetooth_devices: [scale('LUNAR')],
      } as Partial<ISettings>),
    ).toBeDefined();
    // One scale that is no Acaia has no value of Acaia on its page.
    expect(
      heartbeat({
        scale_id: 'S1',
        bluetooth_scale_acaia_connection_mode: 'V1',
        known_bluetooth_devices: [scale('BOOKOOSCALE')],
      } as Partial<ISettings>),
    ).toBeUndefined();
    expect(
      mode({
        scale_id: 'S1',
        known_bluetooth_devices: [scale('BOOKOOSCALE')],
      } as Partial<ISettings>),
    ).toBeUndefined();
    // Two scales with roles of their own: the global values belong to neither.
    const two = {
      scale_id: 'S1',
      bluetooth_scale_acaia_connection_mode: 'V1',
      known_bluetooth_devices: [
        scale('LUNAR'),
        { ...scale('LUNAR'), id: 'S2' },
      ],
      scale_setups: [
        { id: 'S1', role: 'espresso' },
        { id: 'S2', role: 'filter' },
      ],
    } as Partial<ISettings>;
    expect(heartbeat(two)).toBeUndefined();
    expect(
      hit(
        searchSettings('command delay', en, en, settings(two)),
        'scale.commandDelay',
      ),
    ).toBeUndefined();
  });

  it('leads a search for the heartbeat to the connection mode that hides it', () => {
    const found = (fields: Partial<ISettings>) =>
      searchSettings('heartbeat', en, en, settings(fields)).map(({ id }) => id);

    expect(found({ bluetooth_scale_acaia_connection_mode: 'V3' })).toEqual([
      'scale.acaiaConnectionMode',
    ]);
    // On the page of an Acaia that always uses the open protocol, no mode shows either.
    expect(
      found({
        scale_id: 'S1',
        bluetooth_scale_acaia_connection_mode: 'V1',
        known_bluetooth_devices: [
          {
            kind: BluetoothTypes.SCALE,
            type: ScaleType.LUNAR,
            id: 'S1',
            name: 'ACAIAS-P1A2B',
            label: '',
            last_connected: 0,
            platform: '',
          },
        ],
      }),
    ).toEqual(['devices.scale']);
  });

  it('sorts by score, best first', () => {
    const hits = searchSettings('scale', en, en, defaults);
    const scores = hits.map((found) => found.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('answers 1000 searches in under 200 ms', () => {
    searchSettings('warm', de, en, defaults);
    const queries = ['tara', 'waage', 'export', 'vibration', 'ｽｹｰﾙ'];
    // The best of three rounds: a busy CI runner with coverage stalls single
    // rounds, which says nothing about the search.
    const rounds = [0, 1, 2].map(() => {
      const start = performance.now();
      for (let i = 0; i < 1000; i++) {
        searchSettings(queries[i % queries.length], de, en, defaults);
      }
      return performance.now() - start;
    });
    expect(Math.min(...rounds)).toBeLessThan(200);
  });
});

describe('hitGroups', () => {
  const on = settings({ bluetooth_scale_tare_on_brew: true });

  it('groups the hits and offers plain switches in place', () => {
    const groups = hitGroups(searchSettings('tara', de, en, on), de, en, on);
    expect(groups[0].group).toBe('geraete');
    expect(groups[0].labelKey).toBe('SETTINGS_GROUP.DEVICES');
    const tare = groups[0].rows.find((row) => row.id === 'scale.tareOnOpen');
    expect(tare).toEqual({
      id: 'scale.tareOnOpen',
      label: de.SMART_SCALE_TARE_ON_BREW,
      path: 'Geräte › Waage',
      also: 'Tara',
      toggle: { field: 'bluetooth_scale_tare_on_brew', on: true },
    });
  });

  it('leads switches with more to them and other controls to their place', () => {
    const analytics = hitGroups(
      searchSettings('analytics', en, en, on),
      en,
      en,
      on,
    )
      .flatMap((group) => group.rows)
      .find((row) => row.id === 'privacy.analytics');
    expect(analytics?.toggle).toBeUndefined();

    const language = hitGroups(
      searchSettings('language', en, en, on),
      en,
      en,
      on,
    )
      .flatMap((group) => group.rows)
      .find((row) => row.id === 'general.language');
    expect(language).toEqual({
      id: 'general.language',
      label: en.PAGE_SETTINGS_LANGUAGE,
      path: 'General',
    });
  });

  it('tells hits with the same name apart by their path', () => {
    const shown = settings();
    const paths = (query: string, ids: string[]) => {
      const rows = hitGroups(
        searchSettings(query, en, en, shown),
        en,
        en,
        shown,
      ).flatMap((group) => group.rows);
      return ids.map((id) => rows.find((row) => row.id === id)?.path);
    };

    const timerStart = paths(en.SETTINGS_STEPPER.TIMER_START_AT_WEIGHT, [
      'scale.startAtWeight',
      'temperature.startAtTemperature',
    ]);
    expect(timerStart).toEqual([
      `Devices › ${en.DEVICES.KIND.SCALE}`,
      `Devices › ${en.DEVICES.KIND.TEMPERATURE}`,
    ]);
    const realtime = paths(en.BREW_FLOW_WEIGHT_REALTIME, [
      'graph.filterRealtimeFlow',
      'graph.espressoRealtimeFlow',
      'graph.colorRealtimeFlow',
    ]);
    expect(new Set(realtime).size).toBe(3);
    expect(realtime[0]).toBe(
      `Devices › Live graph › ${en.PAGE_SETTINGS_TAB_BLUETOOTH_SCALE_SHOW_GRAPHS_FILTER}`,
    );
  });

  it('shows the English name marked as English where the translation is missing', () => {
    const dict = JSON.parse(JSON.stringify(de)) as Record<string, unknown>;
    delete dict.SMART_SCALE_TARE_ON_BREW;
    const hits = searchSettings('tare', dict as Translations, en, on);
    const row = hitGroups(hits, dict as Translations, en, on)
      .flatMap((group) => group.rows)
      .find((each) => each.id === 'scale.tareOnOpen');
    expect(row?.label).toBe(en.SMART_SCALE_TARE_ON_BREW);
    expect(row?.lang).toBe('en');
  });

  it('reads and writes nested fields by their dotted path', () => {
    const graphs = settings();
    expect(fieldValue(graphs, 'graph.FILTER.weight')).toBe(
      graphs.graph.FILTER.weight,
    );
    expect(fieldValue(graphs, 'graph.NOPE.weight')).toBeUndefined();
    expect(fieldPatch('graph.FILTER.weight', false)).toEqual({
      graph: { FILTER: { weight: false } },
    });
    expect(fieldPatch('wake_lock', true)).toEqual({ wake_lock: true });
  });
});

describe('markHits', () => {
  it('marks the first occurrence of each query word, folded as the search folds', () => {
    expect(markHits('Tare scale on new brew', 'tare')).toEqual([
      { text: 'Tare', hit: true },
      { text: ' scale on new brew', hit: false },
    ]);
    expect(markHits('Größe der Grafik', 'grosse graf')).toEqual([
      { text: 'Größe', hit: true },
      { text: ' der ', hit: false },
      { text: 'Graf', hit: true },
      { text: 'ik', hit: false },
    ]);
  });

  it('marks a shortened word at the start of a word, as the search finds it', () => {
    expect(markHits('Timer starten', 'startx')).toEqual([
      { text: 'Timer ', hit: false },
      { text: 'start', hit: true },
      { text: 'en', hit: false },
    ]);
    expect(markHits('Restart', 'startx')).toEqual([
      { text: 'Restart', hit: false },
    ]);
  });

  it('marks nothing without a query or a hit', () => {
    expect(markHits('Timer', '')).toEqual([{ text: 'Timer', hit: false }]);
    expect(markHits('Timer', 'scale')).toEqual([{ text: 'Timer', hit: false }]);
    expect(markHits('', 'scale')).toEqual([]);
  });
});
