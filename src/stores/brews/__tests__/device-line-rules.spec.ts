import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import type { BrewAction, BrewState } from '../../../brew-session/brew-session';
import { MACHINE_CAPABILITIES } from '../../../brew-session/rules/machine-capabilities';
import {
  recordingSources,
  sourcesOf,
  type ConnectedForBrew,
} from '../../../brew-session/rules/measure-sources';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { fileTranslator } from '../../../test-utils/translator';
import {
  cellsNamedBy,
  deviceLines,
  deviceStatus,
  readingCells,
  sourceNames,
} from '../device-line-rules';
import type { DeviceFacts } from '../device-standing-rules';
import type { DeviceKey } from '../device-text';
import { deviceWarnings } from '../device-warning-rules';

const GERMAN = { t: fileTranslator(de), language: 'de' };
const ENGLISH = { t: fileTranslator(en), language: 'en' };

/** All that the app knows, so that a new one gets its sentences as well. */
const MACHINES: Readonly<
  Record<Exclude<PreparationDeviceType, PreparationDeviceType.NONE>, string>
> = {
  [PreparationDeviceType.SANREMO_YOU]: 'Sanremo YOU',
  [PreparationDeviceType.METICULOUS]: 'Meticulous',
  [PreparationDeviceType.XENIA]: 'Xenia',
  [PreparationDeviceType.MOVE2]: 'Move 2',
  [PreparationDeviceType.GAGGIMATE]: 'GaggiMate',
  [PreparationDeviceType.GAGGIUINO]: 'Gaggiuino',
};
const DEVICES = {
  scale: 'Bookoo Themis',
  pressureSensor: 'Popsicle',
  thermometer: 'Combustion',
  refractometer: 'DiFluid R2',
} as const;

/** The states of a brew, each as the brew session tells it. */
const STATES: Readonly<
  Record<'before' | 'starting' | 'waiting' | 'running' | 'done', BrewState>
> = {
  before: { phase: 'before' },
  starting: { phase: 'starting' },
  waiting: { phase: 'waiting', for: 'machine' },
  running: { phase: 'running', startedBy: 'button', weightIgnored: false },
  done: { phase: 'done', shot: undefined },
};
const IGNORED: BrewState = {
  phase: 'running',
  startedBy: 'button',
  weightIgnored: true,
};
const WAITS_FOR_SCALE: BrewState = { phase: 'waiting', for: 'scale' };
const EVERY_STATE = [...Object.values(STATES), IGNORED, WAITS_FOR_SCALE];
const OFFERED: ReadonlySet<BrewAction> = new Set(['start', 'tare']);
const AT_36 = { grams: 36 };
const BY_MACHINE = { ...AT_36, by: 'machine' } as const;
const BY_WEBHOOK = { ...AT_36, by: 'webhook' } as const;

/**
 * What is connected: "XENIA scale thermometer". A minus says that it is set up, but not
 * connected, and "silent" that the scale has sent nothing since it came back into a brew.
 */
function connected(brew: string): ConnectedForBrew {
  const words = brew.split(' ');
  const machine = Object.keys(MACHINES).find(
    (type) => words.includes(type) || words.includes(`-${type}`),
  ) as PreparationDeviceType;
  return {
    machine,
    machineAway: words.includes(`-${machine}`),
    scale: words.includes('scale') || words.includes('cells'),
    scaleSilent: words.includes('silent'),
    twoWeights: words.includes('cells'),
    pressureSensor: words.includes('pressureSensor'),
    thermometer: words.includes('thermometer'),
    espresso: !words.includes('filter'),
    barista: words.includes('barista'),
  };
}

function factsOf(
  brew: string,
  changes: Partial<DeviceFacts> = {},
): DeviceFacts {
  const words = brew.replace('cells', 'scale').split(' ');
  const { machine, machineAway } = connected(brew);
  const known = Object.entries(DEVICES)
    .filter(([role]) => words.includes(role) || words.includes(`-${role}`))
    .map(([role, name]) => [role, { name, connected: words.includes(role) }]);
  return {
    state: STATES.before,
    offers: OFFERED,
    sources: sourcesOf(connected(brew)),
    silent: {},
    stopsAt: null,
    machine: machine && {
      type: machine,
      name: MACHINES[machine],
      connected: !machineAway,
    },
    devices: Object.fromEntries(known) as DeviceFacts['devices'],
    readsTds: true,
    ...changes,
  };
}

/** A brew that began with `before` and has what `now` says. */
function running(
  before: string,
  now: string,
  changes: Partial<DeviceFacts> = {},
): DeviceFacts {
  const start = connected(before);
  const rest = connected(now);
  return factsOf(now, {
    state: STATES.running,
    sources: recordingSources(sourcesOf(start), {
      ...rest,
      machineUnreachable: start.machineAway && rest.machineAway,
    }),
    ...changes,
  });
}

/** The same brew a moment later, with what `now` says. */
function later({ state, sources }: DeviceFacts, now: string): DeviceFacts {
  return factsOf(now, {
    state,
    sources: recordingSources(sources, connected(now)),
  });
}

/** "weight: Bookoo Themis verbunden", and a dash for a value that nobody sends. */
const cells = (facts: DeviceFacts) =>
  readingCells(facts, GERMAN).map(
    ({ value, name, state, note, away }) =>
      `${value}${away ? ' –' : ''}${note ? ` (${note})` : ''}: ${name} ${state}`,
  );
const keyOf = (key: DeviceKey | undefined) => (key ? [key.text] : []);
/** The two sentences of each warning and the word on its key. */
const warnings = (facts: DeviceFacts) =>
  deviceWarnings(facts, GERMAN).map(({ text, more, key }) => [
    text,
    ...(more ? [more] : []),
    ...keyOf(key),
  ]);
/**
 * A row of the sheet as it is read: name, role, state behind its dot or ring, reason,
 * what it reads, key. A "!" behind the state warns.
 */
const lines = (facts: DeviceFacts) =>
  deviceLines(facts, GERMAN).map(
    ({ name, role, state, isOn, warn, battery, reason, reads, key }) =>
      [
        name,
        role,
        `${isOn ? '●' : '○'} ${state}${warn ? '!' : ''}`,
        ...[battery, reason, reads].filter(Boolean),
        ...keyOf(key).map((text) => `[${text}]`),
      ].join(' · '),
  );
const line = (facts: DeviceFacts, name: string) =>
  lines(facts).find((row) => row.startsWith(name));

describe('the devices of a brew', () => {
  describe('from none to five', () => {
    it('0: only the phone', () => {
      const facts = factsOf('filter');

      expect(cells(facts)).toEqual([]);
      expect(warnings(facts)).toEqual([]);
      expect(lines(facts)).toEqual([]);
    });

    it('1: a scale', () => {
      const facts = factsOf('filter scale');

      expect(cells(facts)).toEqual(['weight: Bookoo Themis verbunden']);
      expect(warnings(facts)).toEqual([]);
      expect(lines(facts)).toEqual([
        'Bookoo Themis · Waage · ● verbunden · onScale · [Tara]',
      ]);
    });

    it('1: a scale for which a webhook stops the pump', () => {
      const facts = factsOf('scale', { stopsAt: BY_WEBHOOK });

      expect(warnings(facts)).toEqual([]);
      expect(lines(facts)).toHaveSize(1);
    });

    it('2: a machine and a scale', () => {
      const facts = factsOf('SANREMO_YOU scale');

      expect(cells(facts)).toEqual([
        'weight: Bookoo Themis verbunden',
        'pressure: Sanremo YOU verbunden',
        'temperature: Sanremo YOU verbunden',
      ]);
      expect(warnings(facts)).toEqual([]);
      expect(lines(facts)).toEqual([
        'Sanremo YOU · Maschine · ● verbunden · misst Druck und Temperatur',
        'Bookoo Themis · Waage · ● verbunden · onScale · [Tara]',
      ]);
    });

    it('3: a lever with scale, pressure sensor and thermometer', () => {
      const facts = factsOf('scale pressureSensor thermometer', {
        offers: new Set(['tare', 'zeroPressure']),
      });

      expect(cells(facts)).toEqual([
        'weight: Bookoo Themis verbunden',
        'pressure: Popsicle verbunden',
        'temperature: Combustion verbunden',
      ]);
      expect(warnings(facts)).toEqual([]);
      expect(lines(facts)).toEqual([
        'Bookoo Themis · Waage · ● verbunden · onScale · [Tara]',
        'Popsicle · Drucksensor · ● verbunden · pressure · [Druck auf null]',
        'Combustion · Thermometer · ● verbunden · temperature',
      ]);
    });

    it('3: a pour over with scale, thermometer and refractometer', () => {
      const facts = factsOf('filter scale thermometer refractometer');

      expect(cells(facts)).toEqual([
        'weight: Bookoo Themis verbunden',
        'temperature: Combustion verbunden',
      ]);
      expect(line(facts, 'DiFluid R2')).toBe(
        'DiFluid R2 · Refraktometer · ● verbunden · TDS nach der Brühung lesen',
      );
      expect(line({ ...facts, readsTds: false }, 'DiFluid R2')).toBe(
        'DiFluid R2 · Refraktometer · ● verbunden',
      );
    });

    it('4: a machine that weighs beside a scale and two sensors', () => {
      const facts = factsOf('METICULOUS scale pressureSensor thermometer', {
        offers: new Set(['start']),
      });

      expect(cells(facts)).toEqual([
        'weight: Meticulous verbunden',
        'pressure: Meticulous verbunden',
        'temperature: Combustion verbunden',
      ]);
      expect(warnings(facts)).toEqual([]);
      // Beans are weighed on the scale all the same.
      expect(lines(facts)).toEqual([
        'Meticulous · Maschine · ● verbunden · misst Gewicht und Druck',
        'Bookoo Themis · Waage · ● verbunden · Gewicht kommt von der Meticulous · onScale',
        'Popsicle · Drucksensor · ● verbunden · Druck kommt von der Meticulous',
        'Combustion · Thermometer · ● verbunden · temperature',
      ]);
    });

    it('5: a machine and each kind of device, of which two do not count', () => {
      const facts = factsOf(
        'XENIA scale pressureSensor thermometer refractometer',
      );

      expect(cells(facts)).toEqual([
        'weight: Bookoo Themis verbunden',
        'pressure: Xenia verbunden',
        'temperature: Xenia verbunden',
      ]);
      expect(warnings(facts)).toEqual([]);
      expect(lines(facts)).toEqual([
        'Xenia · Maschine · ● verbunden · misst Druck und Temperatur',
        'Bookoo Themis · Waage · ● verbunden · onScale · [Tara]',
        'Popsicle · Drucksensor · ● verbunden · Druck kommt von der Xenia',
        'Combustion · Thermometer · ● verbunden · Temperatur kommt von der Xenia',
        'DiFluid R2 · Refraktometer · ● verbunden · TDS nach der Brühung lesen',
      ]);
    });
  });

  describe('name their values', () => {
    const namedBy = (brew: string) =>
      cellsNamedBy(readingCells(factsOf(brew), GERMAN));

    it('by the device while there are two of them at most', () => {
      expect(namedBy('scale')).toBe('device');
      expect(namedBy('filter scale thermometer')).toBe('device');
      expect(namedBy('scale pressureSensor thermometer')).toBe('value');
      expect(namedBy('SANREMO_YOU scale')).toBe('value');
    });

    it('by the value where one device sends both', () => {
      expect(namedBy('METICULOUS')).toBe('value');
      expect(namedBy('filter cells')).toBe('value');

      const both = { name: 'ESPROFILE', connected: true };
      const facts = factsOf('pressureSensor thermometer', {
        devices: { pressureSensor: both, thermometer: both },
      });
      expect(cellsNamedBy(readingCells(facts, GERMAN))).toBe('value');
    });

    it('with the longest number that comes there in such a brew', () => {
      const longest = (brew: string, words = GERMAN) =>
        readingCells(factsOf(brew), words).map(
          ({ value, longest: text }) => `${value} ${text}`,
        );

      expect(longest('scale pressureSensor thermometer')).toEqual([
        'weight 36,0',
        'pressure 10,0',
        'temperature 93,0',
      ]);
      expect(longest('filter cells', ENGLISH)).toEqual([
        'weight 250.0',
        'secondWeight 220.0',
      ]);
    });

    it('and tell for each who sends it, also a device that is gone', () => {
      const names = (brew: string) =>
        sourceNames(readingCells(factsOf(brew), GERMAN));

      expect(names('XENIA scale')).toEqual({
        weight: 'Bookoo Themis',
        pressure: 'Xenia',
        temperature: 'Xenia',
      });
      expect(names('filter cells')).toEqual({
        weight: 'Bookoo Themis',
        secondWeight: 'Bookoo Themis',
      });
      expect(names('-pressureSensor')).toEqual({ pressure: 'Popsicle' });
      expect(names('filter')).toEqual({});
    });
  });

  it('show both weights of a scale with two cells, but not for an espresso', () => {
    const facts = factsOf('filter cells');

    expect(cells(facts)).toEqual([
      'weight: Bookoo Themis verbunden',
      'secondWeight: Bookoo Themis verbunden',
    ]);
    expect(line(facts, 'Bookoo Themis')).toContain('wiegt Wasser und Kaffee');
    expect(cells(factsOf('cells'))).toEqual([
      'weight: Bookoo Themis verbunden',
    ]);
    expect(line(factsOf('cells'), 'Bookoo Themis')).not.toContain('wiegt');
    // Gone in the brew: nothing moves as that ends.
    const gone = running('filter cells', 'filter -scale');
    for (const state of [STATES.running, STATES.done]) {
      expect(cells({ ...gone, state }))
        .withContext(state.phase)
        .toEqual([
          'weight –: Bookoo Themis nicht verbunden',
          'secondWeight –: Bookoo Themis nicht verbunden',
        ]);
    }
  });

  describe('of which one is not connected', () => {
    it('keep its value as a dash and offer to try again', () => {
      const facts = factsOf('scale -pressureSensor thermometer');

      expect(cells(facts)).toEqual([
        'weight: Bookoo Themis verbunden',
        'pressure –: Popsicle nicht verbunden',
        'temperature: Combustion verbunden',
      ]);
      expect(warnings(facts)).toEqual([
        ['Drucksensor nicht verbunden', 'Erneut versuchen'],
      ]);
      expect(line(facts, 'Popsicle')).toBe(
        'Popsicle · Drucksensor · ○ nicht verbunden! · pressure · [Erneut versuchen]',
      );
    });

    it('name all that are gone in one sentence', () => {
      const missing = (brew: string) =>
        warnings(factsOf(brew)).map(([text]) => text);

      expect(missing('-scale')).toEqual(['Waage nicht verbunden']);
      expect(missing('-thermometer')).toEqual(['Thermometer nicht verbunden']);
      expect(missing('-scale -pressureSensor')).toEqual([
        'Waage und Drucksensor nicht verbunden',
      ]);
      expect(missing('-scale -thermometer')).toEqual([
        'Waage und Thermometer nicht verbunden',
      ]);
      expect(missing('-pressureSensor -thermometer')).toEqual([
        'Drucksensor und Thermometer nicht verbunden',
      ]);
      expect(missing('-scale -pressureSensor -thermometer')).toEqual([
        'Waage, Drucksensor und Thermometer nicht verbunden',
      ]);
    });

    it('say with one key which of them it tries', () => {
      const [{ devices, key }] = deviceWarnings(
        factsOf('-scale pressureSensor -thermometer'),
        GERMAN,
      );

      expect(devices).toEqual(['scale', 'thermometer']);
      expect(key).toEqual({
        press: 'again',
        text: 'Erneut versuchen',
        said: 'Erneut versuchen, Waage und Thermometer',
      });
    });

    it('say what a missing scale means for the stop', () => {
      const without = (changes: Partial<DeviceFacts>) =>
        warnings(factsOf('SANREMO_YOU -scale', changes));

      expect(without({ stopsAt: BY_MACHINE })).toEqual([
        [
          'Waage nicht verbunden',
          'Ohne Waage stoppt die App nicht.',
          'Erneut versuchen',
        ],
      ]);
      expect(without({ stopsAt: BY_WEBHOOK })).toEqual([
        [
          'Waage nicht verbunden',
          'Ohne Waage löst der Webhook nicht aus.',
          'Erneut versuchen',
        ],
      ]);
      expect(without({ stopsAt: null })).toEqual([
        ['Waage nicht verbunden', 'Erneut versuchen'],
      ]);
      // After the shot there is nothing left to stop.
      expect(without({ stopsAt: BY_MACHINE, state: STATES.done })).toEqual([
        ['Waage nicht verbunden', 'Erneut versuchen'],
      ]);
    });

    it('do not miss one that the user has taken out of the app since the brew', () => {
      const facts = running('filter cells thermometer', 'filter thermometer', {
        state: STATES.done,
      });

      expect(cells(facts)).toEqual(['temperature: Combustion verbunden']);
      expect(warnings(facts)).toEqual([]);
    });

    it('do not miss one that would not count', () => {
      for (const [brew, name, reason] of [
        [
          'XENIA scale -pressureSensor',
          'Popsicle',
          'Druck kommt von der Xenia',
        ],
        [
          'XENIA scale -thermometer',
          'Combustion',
          'Temperatur kommt von der Xenia',
        ],
        [
          'filter scale -pressureSensor',
          'Popsicle',
          'Druck wird nur bei Espresso aufgezeichnet',
        ],
      ]) {
        const facts = factsOf(brew);

        expect(warnings(facts)).withContext(brew).toEqual([]);
        expect(cells(facts).join()).withContext(brew).not.toContain(name);
        const row = line(facts, name);
        expect(row)
          .withContext(brew)
          .toContain(`· ○ nicht verbunden · ${reason}`);
        expect(row).withContext(brew).toContain('[Erneut versuchen]');
      }
      const weighed = factsOf('METICULOUS -scale');
      expect(warnings(weighed)).toEqual([]);
      expect(line(weighed, 'Bookoo Themis')).toBe(
        'Bookoo Themis · Waage · ○ nicht verbunden · Gewicht kommt von der Meticulous · onScale · [Erneut versuchen]',
      );
    });

    it('wait for a thermometer where the machine knows only the first temperature', () => {
      expect(cells(factsOf('MOVE2 scale'))).toEqual([
        'weight: Bookoo Themis verbunden',
        'pressure: Move 2 verbunden',
      ]);
      expect(warnings(factsOf('MOVE2 scale -thermometer'))).toEqual([
        ['Thermometer nicht verbunden', 'Erneut versuchen'],
      ]);
      expect(line(factsOf('MOVE2 thermometer'), 'Combustion')).toBe(
        'Combustion · Thermometer · ● verbunden · temperature',
      );
    });

    it('ask for a scale that nobody has set up only where something stops at a weight', () => {
      expect(cells(factsOf('SANREMO_YOU'))).toEqual([
        'pressure: Sanremo YOU verbunden',
        'temperature: Sanremo YOU verbunden',
      ]);
      expect(warnings(factsOf('SANREMO_YOU'))).toEqual([]);

      const facts = factsOf('', { stopsAt: BY_WEBHOOK });
      expect(cells(facts)).toEqual(['weight –: Waage nicht eingerichtet']);
      expect(warnings(facts)).toEqual([
        [
          'Keine Waage eingerichtet',
          'Ohne Waage löst der Webhook nicht aus.',
          'Verbinden',
        ],
      ]);
      // The sheet has nothing to list yet.
      expect(lines(facts)).toEqual([]);
    });
  });

  describe('of which one sends nothing', () => {
    const SCALE = 'DEVICE_SILENCE_HINT.SCALE';

    it('say it with what helps, and offer nothing', () => {
      const facts = factsOf('scale pressureSensor', {
        silent: { scale: SCALE },
      });

      expect(cells(facts)).toEqual([
        'weight –: Bookoo Themis sendet kein Gewicht',
        'pressure: Popsicle verbunden',
      ]);
      expect(warnings(facts)).toEqual([
        [
          'Die Waage ist verbunden, sendet aber kein Gewicht.',
          'Schalte die Waage aus und wieder ein, BeanConqueror verbindet sich dann von selbst neu.',
        ],
      ]);
      expect(line(facts, 'Bookoo Themis')).toBe(
        'Bookoo Themis · Waage · ● verbunden! · sendet kein Gewicht · onScale',
      );
    });

    it('say it of the pressure sensor and of a scale that waits for a change', () => {
      const both = factsOf('scale pressureSensor', {
        offers: new Set(['tare', 'zeroPressure']),
        silent: {
          scale: 'DEVICE_SILENCE_HINT.SCALE_ON_CHANGE',
          pressure: 'DEVICE_SILENCE_HINT.PRESSURE',
        },
      });

      expect(warnings(both)).toEqual([
        [
          'Die Waage ist verbunden, sendet das Gewicht aber erst, wenn es sich ändert.',
          'Leg etwas auf die Waage.',
        ],
        [
          'Der Drucksensor ist verbunden, sendet aber keine Werte.',
          'Schalte den Sensor aus und wieder ein, BeanConqueror verbindet sich dann von selbst neu.',
        ],
      ]);
      expect(cells(both)[1]).toBe('pressure –: Popsicle sendet keine Werte');
      expect(line(both, 'Popsicle')).toBe(
        'Popsicle · Drucksensor · ● verbunden! · sendet keine Werte · pressure',
      );
    });

    it('say what it means for the stop', () => {
      const more = (changes: Partial<DeviceFacts>) =>
        deviceWarnings(
          factsOf('scale', { silent: { scale: SCALE }, ...changes }),
          GERMAN,
        )[0].more;

      expect(more({ stopsAt: BY_MACHINE })).toMatch(
        /^Ohne Gewicht stoppt die App nicht\. Schalte die Waage aus/,
      );
      expect(more({ stopsAt: BY_WEBHOOK })).toMatch(
        /^Ohne Gewicht löst der Webhook nicht aus\. Schalte/,
      );
      expect(more({ stopsAt: BY_MACHINE, state: STATES.done })).toMatch(
        /^Schalte/,
      );
    });

    it('say in the fewest words what the app does not do then, where there is room for no more', () => {
      const lacks = (brew: string, changes: Partial<DeviceFacts>) =>
        deviceWarnings(factsOf(brew, changes), GERMAN)[0].lacks;
      const silent = { silent: { scale: SCALE } };

      expect(lacks('SANREMO_YOU -scale', { stopsAt: BY_MACHINE })).toBe(
        'Ohne Waage kein Stopp',
      );
      expect(lacks('SANREMO_YOU -scale', { stopsAt: BY_WEBHOOK })).toBe(
        'Ohne Waage kein Stopp',
      );
      expect(lacks('filter -scale', { state: WAITS_FOR_SCALE })).toBe(
        'Ohne Waage kein Start',
      );
      expect(lacks('scale', { ...silent, stopsAt: BY_MACHINE })).toBe(
        'Ohne Gewicht kein Stopp',
      );
      expect(lacks('scale', { ...silent, state: WAITS_FOR_SCALE })).toBe(
        'Ohne Gewicht kein Start',
      );
      expect(lacks('SANREMO_YOU -scale', { stopsAt: null }))
        .withContext('nothing is missing')
        .toBeUndefined();
    });

    it('name one that has gone beside it as well', () => {
      const facts = factsOf('scale -thermometer', { silent: { scale: SCALE } });

      expect(warnings(facts).map(([text]) => text)).toEqual([
        'Die Waage ist verbunden, sendet aber kein Gewicht.',
        'Thermometer nicht verbunden',
      ]);
    });

    it('leave out one that does not count, but for its row', () => {
      const facts = factsOf('METICULOUS scale', { silent: { scale: SCALE } });

      expect(warnings(facts)).toEqual([]);
      expect(line(facts, 'Bookoo Themis')).toBe(
        'Bookoo Themis · Waage · ● verbunden · sendet kein Gewicht · onScale',
      );
    });

    describe('since it came back into a brew', () => {
      /** In that brew, after it, and before the next one. */
      const around = (
        brew: string,
        changes: Partial<DeviceFacts> = {},
      ): [string, DeviceFacts][] => {
        const now = `${brew} silent`;
        const hangs = { silent: { scale: SCALE }, ...changes };
        const facts = running(brew, now, hangs);
        return [
          ['running', facts],
          ['done', { ...facts, state: STATES.done }],
          ['before', factsOf(now, hangs)],
        ];
      };

      it('keep its place and say what helps, until its first weight', () => {
        for (const [phase, facts] of around('scale pressureSensor')) {
          expect(cells(facts))
            .withContext(phase)
            .toEqual([
              'weight –: Bookoo Themis sendet kein Gewicht',
              'pressure: Popsicle verbunden',
            ]);
          expect(warnings(facts))
            .withContext(phase)
            .toEqual([
              [
                'Die Waage ist verbunden, sendet aber kein Gewicht.',
                'Schalte die Waage aus und wieder ein, BeanConqueror verbindet sich dann von selbst neu.',
              ],
            ]);
          expect(line(facts, 'Bookoo Themis'))
            .withContext(phase)
            .toBe(
              'Bookoo Themis · Waage · ● verbunden! · sendet kein Gewicht · onScale',
            );
        }
      });

      it('say also before the next shot that nothing would stop it', () => {
        const more = around('SANREMO_YOU scale', { stopsAt: BY_MACHINE }).map(
          ([phase, facts]) => [
            phase,
            deviceWarnings(facts, GERMAN)[0]?.more?.split('. ')[0],
          ],
        );

        expect(more).toEqual([
          ['running', 'Ohne Gewicht stoppt die App nicht'],
          [
            'done',
            'Schalte die Waage aus und wieder ein, BeanConqueror verbindet sich dann von selbst neu.',
          ],
          ['before', 'Ohne Gewicht stoppt die App nicht'],
        ]);
      });

      it('keep both places of a scale with two cells', () => {
        for (const [phase, facts] of around('filter cells')) {
          expect(cells(facts))
            .withContext(phase)
            .toEqual([
              'weight –: Bookoo Themis sendet kein Gewicht',
              'secondWeight –: Bookoo Themis sendet kein Gewicht',
            ]);
        }
      });

      it('are not said to be wrong while their first weight can still come', () => {
        for (const [phase, facts] of around('scale', { silent: {} })) {
          expect(cells(facts))
            .withContext(phase)
            .toEqual(['weight –: Bookoo Themis verbunden']);
          expect(warnings(facts)).withContext(phase).toEqual([]);
        }
      });

      it('are missed by no brew that a machine weighs', () => {
        for (const [phase, facts] of around('METICULOUS scale')) {
          expect(cells(facts))
            .withContext(phase)
            .toEqual([
              'weight: Meticulous verbunden',
              'pressure: Meticulous verbunden',
            ]);
          expect(warnings(facts)).withContext(phase).toEqual([]);
        }
      });
    });
  });

  describe('with two scales set up', () => {
    const with2 = (
      brew: string,
      scaleSearch: DeviceFacts['scaleSearch'],
      changes: Partial<DeviceFacts> = {},
    ) => factsOf(brew, { scaleSearch, otherScale: 'Acaia Lunar', ...changes });

    it('offer the other one, which nobody misses', () => {
      const facts = with2('scale', 'connected');

      expect(warnings(facts)).toEqual([]);
      expect(lines(facts)).toEqual([
        'Bookoo Themis · Waage · ● verbunden · onScale · [Tara]',
        'Acaia Lunar · Waage · ○ nicht verbunden · [Acaia Lunar verwenden]',
      ]);
      expect(deviceLines(facts, GERMAN)[1].key.said).toBe(
        'Acaia Lunar für diese Brühung verwenden',
      );
      // The most that can be set up at once.
      expect(
        lines(
          with2(
            'XENIA scale pressureSensor thermometer refractometer',
            'connected',
          ),
        ).map((row) => row.split(' · ')[0]),
      ).toEqual([
        'Xenia',
        'Bookoo Themis',
        'Acaia Lunar',
        'Popsicle',
        'Combustion',
        'DiFluid R2',
      ]);
    });

    it('say while the one of the brew is looked for', () => {
      const facts = with2('-scale', 'searching');

      expect(cells(facts)).toEqual(['weight –: Bookoo Themis sucht …']);
      // Its only place says it already.
      expect(warnings(facts)).toEqual([]);
      expect(line(facts, 'Bookoo Themis')).toBe(
        'Bookoo Themis · Waage · ○ sucht …! · onScale',
      );
      expect(warnings({ ...facts, stopsAt: BY_MACHINE })).toEqual([
        ['Waage sucht …', 'Ohne Waage stoppt die App nicht.'],
      ]);
      expect(warnings(with2('-scale pressureSensor', 'searching'))).toEqual([
        ['Waage sucht …'],
      ]);
      expect(warnings(with2('-scale -thermometer', 'searching'))).toEqual([
        ['Waage und Thermometer nicht verbunden', 'Erneut versuchen'],
      ]);
    });

    it('say how a search has ended', () => {
      const facts = with2('-scale', 'not-found');

      expect(cells(facts)).toEqual(['weight –: Bookoo Themis nicht gefunden']);
      expect(warnings(facts)).toEqual([
        ['Waage nicht gefunden', 'Erneut versuchen'],
      ]);
      expect(line(facts, 'Bookoo Themis')).toBe(
        'Bookoo Themis · Waage · ○ nicht gefunden! · onScale · [Erneut versuchen]',
      );
    });

    it('say the same in the row and below once the scale has gone again', () => {
      const facts = with2('-scale', 'connected');

      expect(warnings(facts)).toEqual([
        ['Waage nicht verbunden', 'Erneut versuchen'],
      ]);
      expect(line(facts, 'Bookoo Themis')).toContain('· ○ nicht verbunden! ·');
    });

    it('say why nothing could be looked for, and what helps', () => {
      expect(
        warnings(with2('-scale', 'bluetooth-off', { stopsAt: BY_MACHINE })),
      ).toEqual([
        [
          'Waage nicht gefunden',
          'Ohne Waage stoppt die App nicht. Bluetooth aus oder nicht erlaubt. Einschalten oder in den Einstellungen erlauben.',
          'Erneut versuchen',
        ],
      ]);
      expect(line(with2('-scale', 'bluetooth-off'), 'Bookoo')).toContain(
        'Bluetooth ist aus',
      );
      expect(warnings(with2('-scale', 'permission'))[0][1]).toBe(
        'Kein Zugriff auf Geräte in der Nähe oder den Standort. In den Einstellungen erlauben.',
      );
      expect(line(with2('-scale', 'permission'), 'Bookoo')).toContain(
        'kein Zugriff erlaubt',
      );
    });
  });

  describe('of which the machine', () => {
    const withMachine = (changes: Partial<DeviceFacts['machine']>) => {
      const facts = factsOf('SANREMO_YOU scale');
      return { ...facts, machine: { ...facts.machine, ...changes } };
    };
    const lookingFor = (brew: string) => {
      const facts = factsOf(brew);
      return { ...facts, machine: { ...facts.machine, connected: undefined } };
    };

    it('says whether it is on, where it tells that', () => {
      expect(line(withMachine({ isOff: false }), 'Sanremo')).toContain(
        '· ● an ·',
      );
      expect(line(withMachine({ isOff: true }), 'Sanremo')).toContain(
        '· ○ Standby ·',
      );
      expect(cells(withMachine({ isOff: true }))[1]).toBe(
        'pressure: Sanremo YOU Standby',
      );
    });

    it('is looked for: its values are not there yet, nor a word that something is wrong', () => {
      const looking = lookingFor('-SANREMO_YOU scale');

      expect(cells(looking)).toEqual(['weight: Bookoo Themis verbunden']);
      expect(warnings(looking)).toEqual([]);
      expect(line(looking, 'Sanremo')).toBe(
        'Sanremo YOU · Maschine · ○ sucht …',
      );
    });

    it('is looked for: nobody is missed yet for what it will send', () => {
      const looking = lookingFor('-XENIA scale -pressureSensor -thermometer');

      expect(cells(looking)).toEqual(['weight: Bookoo Themis verbunden']);
      expect(warnings(looking)).toEqual([]);
      expect(line(looking, 'Popsicle')).toBe(
        'Popsicle · Drucksensor · ○ nicht verbunden · [Erneut versuchen]',
      );
      // It sends no temperature, whether it is found or not.
      expect(
        warnings(lookingFor('-METICULOUS -pressureSensor -thermometer')),
      ).toEqual([['Thermometer nicht verbunden', 'Erneut versuchen']]);
    });

    it('is out of reach: what stands beside it measures, and it can be tried again', () => {
      const facts = factsOf('-XENIA scale pressureSensor -thermometer');

      expect(cells(facts)).toEqual([
        'weight: Bookoo Themis verbunden',
        'pressure: Popsicle verbunden',
        'temperature –: Combustion nicht verbunden',
      ]);
      expect(warnings(facts)).toEqual([
        ['Thermometer nicht verbunden', 'Erneut versuchen'],
      ]);
      expect(line(facts, 'Xenia')).toBe(
        'Xenia · Maschine · ○ nicht erreichbar! · [Erneut versuchen]',
      );
    });

    it('is only asked for its shots afterwards', () => {
      expect(line(factsOf('GAGGIMATE scale'), 'GaggiMate')).toBe(
        'GaggiMate · Maschine · ● verbunden',
      );
      expect(cells(factsOf('GAGGIMATE scale'))).toEqual([
        'weight: Bookoo Themis verbunden',
      ]);
    });

    it('joins no brew that began without it', () => {
      const facts = running('scale', 'XENIA scale');

      expect(cells(facts)).toEqual(['weight: Bookoo Themis verbunden']);
      expect(line(facts, 'Xenia')).toBe(
        'Xenia · Maschine · ● verbunden · Zählt ab der nächsten Brühung',
      );
    });
  });

  describe('in the shot', () => {
    it('keep the place of one that fails and say what is missing', () => {
      const facts = running(
        'scale pressureSensor thermometer',
        'scale -pressureSensor thermometer',
      );

      expect(cells(facts)).toEqual([
        'weight: Bookoo Themis verbunden',
        'pressure –: Popsicle nicht verbunden',
        'temperature: Combustion verbunden',
      ]);
      expect(warnings(facts)).toEqual([
        ['Drucksensor nicht verbunden', 'Der Druck fehlt in der Kurve.'],
      ]);
      expect(line(facts, 'Popsicle')).toBe(
        'Popsicle · Drucksensor · ○ nicht verbunden! · pressure',
      );
    });

    it('speak of the scale apart, as its place is another one', () => {
      const all = 'scale pressureSensor thermometer';
      const none = '-scale -pressureSensor -thermometer';

      const found = deviceWarnings(
        running(all, none, { stopsAt: BY_MACHINE }),
        GERMAN,
      );
      expect(found.map(({ devices }) => devices)).toEqual([
        ['scale'],
        ['pressureSensor', 'thermometer'],
      ]);
      expect(found.map(({ text, more }) => [text, more])).toEqual([
        ['Waage nicht verbunden', 'Ohne Waage stoppt die App nicht.'],
        [
          'Drucksensor und Thermometer nicht verbunden',
          'Druck und Temperatur fehlen.',
        ],
      ]);
      expect(warnings(running(all, none))[0]).toEqual([
        'Waage nicht verbunden',
        'Die Uhr läuft weiter.',
      ]);
    });

    it('say it of the thermometer and of the machine', () => {
      expect(warnings(running('thermometer', '-thermometer'))).toEqual([
        ['Thermometer nicht verbunden', 'Die Temperatur fehlt.'],
      ]);
      const lost = (machine: string) =>
        warnings(running(`${machine} scale`, `-${machine} scale`));

      expect(lost('SANREMO_YOU')).toEqual([
        ['Sanremo YOU nicht erreichbar', 'Druck und Temperatur fehlen.'],
      ]);
      expect(lost('MOVE2')).toEqual([
        ['Move 2 nicht erreichbar', 'Der Druck fehlt in der Kurve.'],
      ]);
      expect(lost('METICULOUS')).toEqual([
        ['Meticulous nicht erreichbar', 'Gewicht und Druck fehlen.'],
      ]);
    });

    it('say of a machine that came late only what nobody measures in its place', () => {
      const away = '-METICULOUS pressureSensor';
      const found = running(away, 'METICULOUS pressureSensor');

      expect(cells(found)).toEqual([
        'weight: Meticulous verbunden',
        'pressure: Popsicle verbunden',
      ]);
      expect(warnings(later(found, away))).toEqual([
        ['Meticulous nicht erreichbar', 'Das Gewicht fehlt.'],
      ]);
    });

    it('say of two values without a sentence together that each is missing', () => {
      const facts = running(
        'SANREMO_YOU scale pressureSensor',
        '-SANREMO_YOU scale pressureSensor',
      );
      // No machine of today sends just these two.
      const sources = {
        ...facts.sources,
        weight: 'machine',
        pressure: 'pressureSensor',
      } as const;

      expect(warnings({ ...facts, sources })).toEqual([
        [
          'Sanremo YOU nicht erreichbar',
          'Das Gewicht fehlt. Die Temperatur fehlt.',
        ],
      ]);
    });

    it('no longer miss what was not there as it began', () => {
      const facts = running('scale -thermometer', 'scale -thermometer');

      expect(cells(facts)).toEqual(['weight: Bookoo Themis verbunden']);
      expect(warnings(facts)).toEqual([]);
    });

    it('that waits for its first weight: say that it does not begin without one', () => {
      const waiting = { state: WAITS_FOR_SCALE };
      const gone = [
        'Waage nicht verbunden',
        'Ohne Waage startet die Uhr nicht.',
      ];

      expect(warnings(running('scale', '-scale', waiting))).toEqual([gone]);
      // Whether it would be stopped comes only after that.
      expect(
        warnings(factsOf('-scale', { ...waiting, stopsAt: BY_MACHINE })),
      ).toEqual([gone]);
      expect(
        warnings(
          factsOf('scale', {
            ...waiting,
            silent: { scale: 'DEVICE_SILENCE_HINT.SCALE' },
          }),
        )[0][1],
      ).toMatch(/^Ohne Gewicht startet die Uhr nicht\. Schalte die Waage aus/);
      // While it waits for the machine its clock runs.
      expect(
        warnings(
          running('XENIA scale', 'XENIA -scale', { state: STATES.waiting }),
        ),
      ).toEqual([['Waage nicht verbunden', 'Die Uhr läuft weiter.']]);
    });

    it('still ask for a scale that is to stop it, also where the brew began without one', () => {
      const began = (brew: string, changes: Partial<DeviceFacts>) =>
        warnings(running(brew, brew, changes));

      expect(began('SANREMO_YOU -scale', { stopsAt: BY_MACHINE })).toEqual([
        ['Waage nicht verbunden', 'Ohne Waage stoppt die App nicht.'],
      ]);
      expect(began('', { stopsAt: BY_WEBHOOK })).toEqual([
        ['Keine Waage eingerichtet', 'Ohne Waage löst der Webhook nicht aus.'],
      ]);
      expect(began('SANREMO_YOU -scale', { stopsAt: null })).toEqual([]);
    });

    it('can be tared, but not connected, zeroed or changed', () => {
      const facts = running(
        'scale pressureSensor thermometer',
        'scale pressureSensor -thermometer',
        {
          offers: new Set(['tare', 'zeroPressure']),
          otherScale: 'Acaia Lunar',
          scaleSearch: 'connected',
        },
      );

      for (const phase of ['starting', 'waiting', 'running'] as const) {
        expect(
          deviceLines({ ...facts, state: STATES[phase] }, GERMAN).flatMap(
            ({ key }) => keyOf(key),
          ),
        )
          .withContext(phase)
          .toEqual(['Tara']);
      }
    });

    it('say that the weight is ignored', () => {
      const facts = running('SANREMO_YOU scale', 'SANREMO_YOU scale', {
        state: IGNORED,
      });

      expect(cells(facts)).toEqual([
        'weight (ignoriert): Bookoo Themis Gewicht ignoriert',
        'pressure: Sanremo YOU verbunden',
        'temperature: Sanremo YOU verbunden',
      ]);
      expect(warnings(facts)).toEqual([]);
      expect(line(facts, 'Bookoo Themis')).toBe(
        'Bookoo Themis · Waage · ● Gewicht ignoriert · onScale · [Tara]',
      );
      // Both weights of a scale with two cells are.
      expect(
        cells(running('filter cells', 'filter cells', { state: IGNORED })),
      ).toEqual([
        'weight (ignoriert): Bookoo Themis Gewicht ignoriert',
        'secondWeight (ignoriert): Bookoo Themis Gewicht ignoriert',
      ]);
      // Of a weight that the machine sends, the scale says nothing.
      expect(
        line(
          running('METICULOUS scale', 'METICULOUS scale', {
            state: IGNORED,
          }),
          'Bookoo Themis',
        ),
      ).toContain('· ● verbunden ·');
    });
  });

  it('say how full their battery is, only while they are connected', () => {
    const facts = factsOf('scale -pressureSensor');
    const devices = {
      scale: { ...facts.devices.scale, battery: 80 },
      pressureSensor: { ...facts.devices.pressureSensor, battery: 50 },
    };

    expect(lines({ ...facts, devices })).toEqual([
      'Bookoo Themis · Waage · ● verbunden · Akku 80\u00a0% · onScale · [Tara]',
      'Popsicle · Drucksensor · ○ nicht verbunden! · pressure · [Erneut versuchen]',
    ]);
  });

  it('name the device on each key for a screen reader', () => {
    const said = (facts: DeviceFacts) =>
      deviceLines(facts, GERMAN).flatMap(({ key }) => (key ? [key.said] : []));

    expect(
      said(
        factsOf('-XENIA scale pressureSensor -thermometer', {
          offers: new Set(['tare', 'zeroPressure']),
        }),
      ),
    ).toEqual([
      'Erneut versuchen, Xenia',
      'Tara, Waage tarieren',
      'Druck auf null setzen',
      'Erneut versuchen, Combustion',
    ]);
  });

  describe('in the head of the barista mode', () => {
    const status = (facts: DeviceFacts) =>
      deviceStatus(facts, GERMAN).map(
        ({ text, warn }) => `${text}${warn ? '!' : ''}`,
      );

    it('are machine and scale with their states', () => {
      const facts = factsOf('barista SANREMO_YOU scale pressureSensor');

      expect(
        status({ ...facts, machine: { ...facts.machine, isOff: false } }),
      ).toEqual(['Sanremo YOU an', 'Bookoo Themis verbunden']);
      expect(
        status({ ...facts, machine: { ...facts.machine, isOff: true } })[0],
      ).toBe('Sanremo YOU Standby');
      expect(status(factsOf('barista -SANREMO_YOU -scale'))).toEqual([
        'Sanremo YOU nicht erreichbar!',
        'Bookoo Themis nicht verbunden!',
      ]);
      // A shot can begin before the scale is found, and nothing would stop it.
      const searched = factsOf('barista SANREMO_YOU -scale', {
        scaleSearch: 'searching',
      });
      expect(status(searched)[1]).toBe('Bookoo Themis sucht …!');
      const silent = { scale: 'DEVICE_SILENCE_HINT.SCALE' };
      expect(status({ ...facts, silent })[1]).toBe(
        'Bookoo Themis sendet kein Gewicht!',
      );
    });

    it('say that no scale is set up, and what that means', () => {
      const facts = factsOf('barista SANREMO_YOU');

      expect(status(facts)).toEqual(['Sanremo YOU verbunden', 'keine Waage!']);
      // Its programs stop at a weight, whichever comes next.
      expect(warnings(facts)).toEqual([
        [
          'Keine Waage eingerichtet',
          'Ohne Waage stoppt die App nicht.',
          'Verbinden',
        ],
      ]);
    });
  });

  it('are named in English as well', () => {
    const facts = factsOf('XENIA -scale pressureSensor', {
      stopsAt: BY_MACHINE,
    });

    expect(
      deviceLines(facts, ENGLISH).map(({ name, role, state, reason }) =>
        [name, role, state, reason].join(' · '),
      ),
    ).toEqual([
      'Xenia · Machine · connected · measures pressure and temperature',
      'Bookoo Themis · Scale · not connected · ',
      'Popsicle · Pressure sensor · connected · Pressure comes from the Xenia',
    ]);
    expect(deviceWarnings(facts, ENGLISH)).toEqual([
      {
        devices: ['scale'],
        text: 'Scale not connected',
        more: 'Without a scale the app does not stop.',
        lacks: 'No scale, no stop',
        key: {
          press: 'again',
          text: 'Try again',
          said: 'Try again, Scale',
        },
      },
    ]);
  });
});

/**
 * Every setup in every state of its brew, to find a sentence without a text and
 * a device that nobody explains.
 */
describe('whatever is set up', () => {
  const MOMENTS = EVERY_STATE.flatMap((state) =>
    [null, BY_MACHINE, BY_WEBHOOK].map((stopsAt) => ({ state, stopsAt })),
  );
  const OFFERS: ReadonlySet<BrewAction> = new Set(['tare', 'zeroPressure']);

  /** What a scale can say besides that it is connected or not. */
  const scaleStates = (setup: string): Partial<DeviceFacts>[] => {
    if (setup.includes('-scale')) {
      return [{}, { scaleSearch: 'searching' }, { scaleSearch: 'permission' }];
    }
    const silent = {
      scale: 'DEVICE_SILENCE_HINT.SCALE',
      pressure: 'DEVICE_SILENCE_HINT.PRESSURE',
    };
    if (setup.includes('silent')) {
      return [{ silent }];
    }
    return /scale|cells/.test(setup) ? [{}, { silent }] : [{}];
  };

  const setups = [
    ['', 'filter', 'barista'],
    ['', ...Object.keys(MACHINES).flatMap((type) => [type, `-${type}`])],
    ['', 'scale', 'cells', '-scale', 'scale silent', 'cells silent'],
    ['', 'pressureSensor', '-pressureSensor'],
    ['', 'thermometer', '-thermometer'],
  ].reduce((found, words) =>
    found.flatMap((setup) => words.map((word) => `${setup} ${word}`)),
  );

  /**
   * What a brew with this setup can have begun with: all of it, all but its machine, and
   * no more than there is now.
   */
  const beginningsOf = (setup: string) => {
    const all = setup.replaceAll('-', '');
    // Only machines are written in capitals.
    return new Set([all, all.replace(/\b(?=[A-Z])/, '-'), setup]);
  };

  /** The facts of a setup around its brew, and in the brew with each of its beginnings. */
  const setupIn = (setup: string) => {
    const around = [{ name: setup, facts: factsOf(`${setup} refractometer`) }];
    const inBrew = [...beginningsOf(setup)].map((before) => ({
      name: `${setup}, began with ${before}`,
      facts: running(before, setup),
    }));
    return ({ phase }: BrewState) =>
      phase === 'waiting' || phase === 'running' ? inBrew : around;
  };

  const asked = new Set<string>();
  const words: typeof GERMAN = {
    ...GERMAN,
    t: (key, values) => {
      asked.add(key);
      return GERMAN.t(key, values);
    },
  };
  /** What the user is told, by one name for all the facts. */
  const toldOf = (name: string, facts: DeviceFacts) => {
    try {
      return {
        name,
        facts,
        places: readingCells(facts, words),
        wrong: deviceWarnings(facts, words),
        rows: deviceLines(facts, words),
        status: deviceStatus(facts, words),
      };
    } catch (error) {
      throw new Error(`${name}: ${String(error)}`, { cause: error });
    }
  };
  type Told = ReturnType<typeof toldOf>;

  const everySetup = (): Told[] =>
    setups.flatMap((setup) => {
      const factsIn = setupIn(setup);
      return MOMENTS.flatMap((moment) =>
        factsIn(moment.state).flatMap(({ name, facts }) =>
          scaleStates(setup).map((ofScale) => {
            const now = { ...moment, ...ofScale };
            return toldOf(`${name} ${JSON.stringify(now)}`, {
              ...facts,
              offers: OFFERS,
              ...now,
            });
          }),
        ),
      );
    });
  let told: Told[] | undefined;
  /** For all cases once, by the first of them: an error in a beforeAll() ends the whole run. */
  const everyOne = () => (told ??= everySetup());
  afterAll(() => {
    told = undefined;
  });

  const namesOf = (isBroken: (one: Told) => boolean) =>
    everyOne()
      .filter(isBroken)
      .map(({ name }) => name);

  it('each sentence has its text in both languages, and none is left over', () => {
    everyOne();
    // Said of a machine that came late alone, which is no setup of its own here.
    asked.add('BREW_DEVICE.MISSING.WEIGHT');
    for (const key of asked) {
      expect(() => ENGLISH.t(key))
        .withContext(key)
        .not.toThrow();
    }
    const keysOf = (texts: object, path: string): string[] =>
      Object.entries(texts).flatMap(([key, text]) =>
        typeof text === 'string'
          ? [`${path}.${key}`]
          : keysOf(text as object, `${path}.${key}`),
      );

    expect(
      keysOf(de.BREW_DEVICE, 'BREW_DEVICE').filter((key) => !asked.has(key)),
    ).toEqual([]);
  });

  it('each device has one row', () => {
    expect(
      namesOf(
        ({ rows }) =>
          new Set(rows.map(({ device }) => device)).size !== rows.length,
      ),
    ).toEqual([]);
  });

  it('none that is connected goes without a value or a reason', () => {
    expect(
      namesOf(({ rows, facts: { machine } }) =>
        rows.some(
          ({ device, isOn, reads, reason }) =>
            isOn &&
            !reads &&
            !reason &&
            // One whose shots are imported measures nothing of the brew.
            !(
              device === 'machine' &&
              MACHINE_CAPABILITIES[machine.type].importOnly
            ),
        ),
      ),
    ).toEqual([]);
  });

  it('each value has one place, and a dash there is explained below or by a search', () => {
    expect(
      namesOf(
        ({ places }) =>
          new Set(places.map(({ value }) => value)).size !== places.length,
      ),
    ).toEqual([]);
    expect(
      namesOf(({ places, wrong, facts }) =>
        places.some(
          ({ device, away }) =>
            away !==
            (wrong.some(({ devices }) => devices.includes(device)) ||
              (device === 'scale' && facts.scaleSearch === 'searching')),
        ),
      ),
    ).toEqual([]);
  });

  it('no scale that should weigh the brew, but hangs, is passed over', () => {
    expect(
      namesOf(
        ({ wrong, facts: { sources, silent } }) =>
          sources.weight === 'scale' &&
          silent.scale !== undefined &&
          !wrong.some(({ devices }) => devices.includes('scale')),
      ),
    ).toEqual([]);
  });

  it('nothing can be done in the shot but taring', () => {
    expect(
      namesOf(
        ({ facts: { state }, rows, wrong }) =>
          state.phase !== 'before' &&
          state.phase !== 'done' &&
          [...rows, ...wrong].some(({ key }) => key && key.press !== 'tare'),
      ),
    ).toEqual([]);
  });
});
