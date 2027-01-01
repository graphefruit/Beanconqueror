import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { MACHINE_CAPABILITIES } from '../machine-capabilities';
import {
  recordingSources,
  somethingDelivers,
  sourcesOf,
  suppliersInReach,
  type ConnectedForBrew,
  type MeasureSources,
  type Suppliers,
} from '../measure-sources';

/**
 * The tables are read as they stand: two spaces or more end a cell, a line of
 * one cell is a heading, "-" is nobody. "barista filter" is the barista mode
 * with a method of another style, "cells" a scale with two of them, "sensor" the
 * pressure sensor. A machine that is "away" does not answer, one that is "unreachable"
 * was looked for in vain as the brew began and has sent nothing since, and a scale that
 * is "silent" has sent nothing since it came back.
 */
function rowsOf(table: string): Record<string, string>[] {
  const [names, ...lines] = table
    .split('\n')
    .map((line) => line.trim().split(/ {2,}/))
    .filter((cells) => cells.length > 1);
  return lines.map((cells) =>
    Object.fromEntries(names.map((name, i) => [name, cells[i]])),
  );
}

/** "espresso" and "SANREMO_YOU scale sensor" of a table. */
function brewWith(kind: string, connected: string): ConnectedForBrew {
  const words = connected.split(' ');
  return {
    machine: Object.values(PreparationDeviceType).find((type) =>
      words.includes(type),
    ),
    machineAway: words.includes('away') || words.includes('unreachable'),
    machineUnreachable: words.includes('unreachable'),
    scale: words.includes('scale') || words.includes('cells'),
    scaleSilent: words.includes('silent'),
    twoWeights: words.includes('cells'),
    pressureSensor: words.includes('sensor'),
    thermometer: words.includes('thermometer'),
    espresso: !kind.includes('filter'),
    barista: kind.includes('barista'),
  };
}

/** The answer in the words of the tables. */
function asRow(sources: MeasureSources): Record<string, string> {
  const inWords = (names: readonly string[]) =>
    names.join(' ').replaceAll('pressureSensor', 'sensor') || '-';
  const ends = Object.entries(sources.endBy).filter(([, can]) => can);
  return {
    weight: sources.weight ?? '-',
    second: sources.secondWeight ?? '-',
    pressure: inWords([sources.pressure ?? '-']),
    temperature: sources.temperature ?? '-',
    water: sources.water ?? '-',
    clock: sources.clock ?? '-',
    'ends by': inWords(ends.map(([by]) => by)),
    unused: inWords(sources.unused.map(({ device }) => device)),
  };
}

const MACHINES = ['nothing', ...Object.values(PreparationDeviceType)];
const KINDS = ['espresso', 'filter', 'barista', 'barista filter'];

/** Everything that can be connected for a kind of brew. */
function everythingFor(kind: string): readonly ConnectedForBrew[] {
  const beside = ['', 'scale', 'cells'].flatMap((scale) =>
    ['', 'sensor'].flatMap((sensor) =>
      ['', 'thermometer'].map((last) => `${scale} ${sensor} ${last}`),
    ),
  );
  return MACHINES.flatMap((machine) =>
    beside.map((devices) => brewWith(kind, `${machine} ${devices}`)),
  );
}

const VALUES = [
  'weight',
  'secondWeight',
  'pressure',
  'temperature',
  'water',
] as const;

describe('the sources of a brew', () => {
  for (const { brew, connected, ...sources } of rowsOf(`
    brew            connected                             weight   second  pressure  temperature  water    clock        ends by           unused
    no machine is connected, also where the method has one
    espresso        nothing                               -        -       -         -            -        -            -                 -
    espresso        scale sensor thermometer              scale    -       sensor    thermometer  -        weight       weight            -
    espresso        scale                                 scale    -       -         -            -        weight       weight            -
    espresso        cells                                 scale    -       -         -            -        weight       weight            -
    espresso        sensor                                -        -       sensor    -            -        pressure     pressure          -
    espresso        sensor thermometer                    -        -       sensor    thermometer  -        pressure     pressure          -
    espresso        thermometer                           -        -       -         thermometer  -        temperature  -                 -
    filter          scale sensor                          scale    -       -         -            -        weight       -                 sensor
    filter          cells thermometer                     scale    scale   -         thermometer  -        weight       -                 -
    filter          sensor                                -        -       -         -            -        -            -                 sensor
    filter          thermometer                           -        -       -         thermometer  -        temperature  -                 -

    a machine that sends pressure, temperature and water
    espresso        SANREMO_YOU cells sensor thermometer  scale    -       machine   machine      machine  weight       weight machine    sensor thermometer
    espresso        SANREMO_YOU sensor                    -        -       machine   machine      machine  pressure     machine           sensor
    espresso        SANREMO_YOU                           -        -       machine   machine      machine  pressure     machine           -
    filter          SANREMO_YOU cells sensor thermometer  scale    scale   machine   machine      machine  weight       machine           sensor thermometer
    filter          SANREMO_YOU                           -        -       machine   machine      machine  pressure     machine           -
    barista         SANREMO_YOU scale sensor thermometer  scale    -       machine   machine      machine  weight       weight machine    sensor thermometer
    barista         SANREMO_YOU                           -        -       machine   machine      machine  pressure     machine           -
    barista filter  SANREMO_YOU cells sensor thermometer  scale    -       machine   machine      machine  weight       weight machine    sensor thermometer
    barista filter  SANREMO_YOU                           -        -       machine   machine      machine  pressure     machine           -

    a machine that weighs
    espresso        METICULOUS cells sensor thermometer   machine  -       machine   -            -        weight       machine           scale sensor thermometer
    espresso        METICULOUS                            machine  -       machine   -            -        weight       machine           -
    filter          METICULOUS cells sensor thermometer   machine  -       machine   -            -        weight       machine           scale sensor thermometer
    filter          METICULOUS                            machine  -       machine   -            -        weight       machine           -

    a machine that sends pressure and temperature
    espresso        XENIA cells sensor thermometer        scale    -       machine   machine      -        weight       weight            sensor thermometer
    espresso        XENIA scale sensor                    scale    -       machine   machine      -        weight       weight            sensor
    espresso        XENIA                                 -        -       machine   machine      -        pressure     pressure          -
    filter          XENIA cells sensor thermometer        scale    scale   machine   machine      -        weight       -                 sensor thermometer
    filter          XENIA                                 -        -       machine   machine      -        pressure     -                 -
    barista         XENIA scale                           scale    -       machine   machine      -        weight       weight            -

    a machine that sends the pressure, and its temperature only at the start
    espresso        MOVE2 cells sensor thermometer        scale    -       machine   machine      -        weight       weight            sensor thermometer
    espresso        MOVE2 scale sensor                    scale    -       machine   machine      -        weight       weight            sensor
    espresso        MOVE2                                 -        -       machine   machine      -        pressure     pressure          -
    filter          MOVE2 cells sensor thermometer        scale    scale   machine   machine      -        weight       -                 sensor thermometer
    filter          MOVE2                                 -        -       machine   machine      -        pressure     -                 -

    machines whose shots are imported
    espresso        GAGGIMATE cells sensor thermometer    scale    -       sensor    thermometer  -        weight       weight            -
    espresso        GAGGIMATE                             -        -       -         -            -        -            -                 -
    filter          GAGGIMATE cells sensor thermometer    scale    scale   -         thermometer  -        weight       -                 sensor
    filter          GAGGIMATE                             -        -       -         -            -        -            -                 -
    espresso        GAGGIUINO cells sensor thermometer    scale    -       sensor    thermometer  -        weight       weight            -
    espresso        GAGGIUINO                             -        -       -         -            -        -            -                 -
    filter          GAGGIUINO cells sensor thermometer    scale    scale   -         thermometer  -        weight       -                 sensor
    filter          GAGGIUINO                             -        -       -         -            -        -            -                 -

    a machine out of reach
    espresso        SANREMO_YOU away                      -        -       machine   machine      machine  -            machine           -
    espresso        SANREMO_YOU away scale sensor         scale    -       sensor    machine      machine  weight       weight machine    -
    espresso        SANREMO_YOU away sensor thermometer   -        -       sensor    thermometer  machine  pressure     pressure machine  -
    filter          SANREMO_YOU away sensor               -        -       machine   machine      machine  -            machine           sensor
    espresso        METICULOUS away                       machine  -       machine   -            -        -            machine           -
    espresso        METICULOUS away scale sensor          scale    -       sensor    -            -        weight       weight machine    -
    espresso        MOVE2 away                            -        -       machine   machine      -        -            -                 -
    espresso        MOVE2 away sensor                     -        -       sensor    machine      -        pressure     pressure          -
    espresso        MOVE2 away thermometer                -        -       machine   thermometer  -        temperature  -                 -
    espresso        METICULOUS away thermometer           machine  -       machine   thermometer  -        temperature  machine           -

    a scale that is silent
    espresso        scale silent                          scale    -       -         -            -        -            -                 -
    espresso        scale silent sensor                   scale    -       sensor    -            -        pressure     pressure          -
    espresso        SANREMO_YOU scale silent              scale    -       machine   machine      machine  pressure     machine           -
    barista         SANREMO_YOU scale silent              scale    -       machine   machine      machine  pressure     machine           -
    espresso        METICULOUS scale silent               machine  -       machine   -            -        weight       machine           scale
  `)) {
    it(`${brew} with ${connected}`, () => {
      expect(asRow(sourcesOf(brewWith(brew, connected)))).toEqual(sources);
    });
  }

  it('say that a machine is missing while it is out of reach, but not one that they await nothing from', () => {
    const isMissing = (connected: string) =>
      sourcesOf(brewWith('espresso', connected)).machineMissing;
    for (const machine of ['SANREMO_YOU', 'METICULOUS', 'XENIA', 'MOVE2']) {
      expect(isMissing(machine)).withContext(machine).toBeFalse();
      expect(isMissing(`${machine} away`))
        .withContext(machine)
        .toBeTrue();
    }
    for (const connected of ['nothing', 'scale silent', 'GAGGIMATE away']) {
      expect(isMissing(connected)).withContext(connected).toBeFalse();
    }
  });

  it('are those without a machine while the method has none', () => {
    for (const brew of KINDS.flatMap(everythingFor)) {
      const without = sourcesOf({ ...brew, machine: undefined });
      for (const machine of [PreparationDeviceType.NONE, null]) {
        expect(sourcesOf({ ...brew, machine })).toEqual(without);
      }
    }
  });

  it('are those of an espresso in the barista mode, whatever the style of the method', () => {
    for (const brew of everythingFor('barista')) {
      expect(sourcesOf({ ...brew, espresso: false })).toEqual(sourcesOf(brew));
    }
  });

  it('take all that a machine sends from the machine, whatever is beside it', () => {
    for (const brew of KINDS.flatMap(everythingFor)) {
      const { live = [] } = MACHINE_CAPABILITIES[brew.machine] ?? {};
      const sources = sourcesOf(brew);
      expect(sources.machine).toBe(live.length > 0 ? brew.machine : null);
      for (const reading of live) {
        expect(sources[reading === 'flow' ? 'weight' : reading]).toBe(
          'machine',
        );
      }
    }
  });

  it('name every connected device once: for a value, or as unused', () => {
    for (const brew of KINDS.flatMap(everythingFor)) {
      const sources = sourcesOf(brew);
      const used = new Set<string>(VALUES.map((value) => sources[value]));
      const unused = sources.unused.map(({ device }) => device);
      for (const device of [
        'scale',
        'pressureSensor',
        'thermometer',
      ] as const) {
        const named = [used.has(device), unused.includes(device)];
        expect(named.filter(Boolean).length).toBe(brew[device] ? 1 : 0);
      }
      expect(unused).not.toContain('machine');
    }
  });

  it('say why nothing is taken from a device', () => {
    const unused = (kind: string, connected: string) =>
      sourcesOf(brewWith(kind, connected)).unused;
    expect(unused('espresso', 'METICULOUS scale sensor')).toEqual([
      { device: 'scale', why: 'machineMeasures' },
      { device: 'pressureSensor', why: 'machineMeasures' },
    ]);
    expect(unused('espresso', 'XENIA thermometer')).toEqual([
      { device: 'thermometer', why: 'machineMeasures' },
    ]);
    expect(unused('espresso', 'METICULOUS thermometer')).toEqual([
      { device: 'thermometer', why: 'notBeside' },
    ]);
    expect(unused('espresso', 'MOVE2 thermometer')).toEqual([
      { device: 'thermometer', why: 'readAtStart' },
    ]);
    expect(unused('filter', 'GAGGIMATE sensor')).toEqual([
      { device: 'pressureSensor', why: 'espressoOnly' },
    ]);
    expect(unused('filter', 'MOVE2 sensor')).toEqual([
      { device: 'pressureSensor', why: 'machineMeasures' },
    ]);
  });
});

describe('the sources of a brew that is recorded', () => {
  for (const { brew, began, now, ...sources } of rowsOf(`
    brew            began                     now                             weight   second  pressure  temperature  water    clock        ends by           unused
    a device fails
    espresso        scale sensor              sensor                          scale    -       sensor    -            -        pressure     pressure          -
    espresso        scale                     nothing                         scale    -       -         -            -        -            -                 -
    espresso        scale sensor              scale                           scale    -       sensor    -            -        weight       weight            -
    espresso        sensor                    nothing                         -        -       sensor    -            -        -            -                 -
    espresso        sensor thermometer        thermometer                     -        -       sensor    thermometer  -        temperature  -                 -
    espresso        scale thermometer         scale                           scale    -       -         thermometer  -        weight       weight            -
    filter          cells                     nothing                         scale    scale   -         -            -        -            -                 -
    espresso        SANREMO_YOU scale sensor  SANREMO_YOU sensor              scale    -       machine   machine      machine  pressure     machine           sensor
    espresso        SANREMO_YOU scale sensor  scale sensor thermometer        scale    -       machine   machine      machine  weight       weight            sensor thermometer
    espresso        SANREMO_YOU               sensor                          -        -       machine   machine      machine  -            -                 sensor
    barista         SANREMO_YOU scale         SANREMO_YOU                     scale    -       machine   machine      machine  pressure     machine           -
    barista         SANREMO_YOU scale         scale                           scale    -       machine   machine      machine  weight       weight            -
    barista filter  SANREMO_YOU cells         SANREMO_YOU                     scale    -       machine   machine      machine  pressure     machine           -
    espresso        METICULOUS scale sensor   scale sensor                    machine  -       machine   -            -        -            -                 scale sensor
    espresso        METICULOUS thermometer    thermometer                     machine  -       machine   -            -        -            -                 thermometer
    espresso        MOVE2 scale               MOVE2                           scale    -       machine   machine      -        pressure     pressure          -
    espresso        MOVE2 thermometer         MOVE2                           -        -       machine   machine      -        pressure     pressure          -
    espresso        MOVE2 sensor              MOVE2 away sensor               -        -       machine   machine      -        -            -                 sensor
    espresso        scale sensor              scale silent sensor             scale    -       sensor    -            -        pressure     pressure          -

    a device joins
    espresso        nothing                   scale sensor thermometer        scale    -       sensor    thermometer  -        weight       weight            -
    espresso        scale                     scale sensor                    scale    -       sensor    -            -        weight       weight            -
    espresso        sensor                    scale sensor                    scale    -       sensor    -            -        weight       weight            -
    filter          scale                     scale sensor                    scale    -       -         -            -        weight       -                 sensor
    filter          nothing                   cells thermometer               scale    scale   -         thermometer  -        weight       -                 -
    filter          scale                     cells                           scale    scale   -         -            -        weight       -                 -
    espresso        SANREMO_YOU               SANREMO_YOU scale sensor        scale    -       machine   machine      machine  weight       weight machine    sensor
    espresso        METICULOUS                METICULOUS scale sensor         machine  -       machine   -            -        weight       machine           scale sensor
    espresso        METICULOUS                METICULOUS thermometer          machine  -       machine   -            -        weight       machine           thermometer
    filter          METICULOUS                METICULOUS cells                machine  -       machine   -            -        weight       machine           scale
    espresso        MOVE2                     MOVE2 thermometer               -        -       machine   machine      -        pressure     pressure          thermometer
    espresso        MOVE2                     thermometer                     -        -       machine   machine      -        -            -                 thermometer
    espresso        GAGGIMATE                 GAGGIMATE scale sensor          scale    -       sensor    -            -        weight       weight            -

    a machine that did not answer at the start does so
    espresso        MOVE2 away                MOVE2                           -        -       machine   machine      -        pressure     pressure          -
    espresso        MOVE2 away sensor         MOVE2 sensor                    -        -       sensor    machine      -        pressure     pressure          -
    espresso        METICULOUS away scale     METICULOUS scale                scale    -       machine   -            -        weight       weight machine    -
    espresso        SANREMO_YOU away sensor   SANREMO_YOU sensor              -        -       sensor    machine      machine  pressure     machine           -

    a machine that could not be reached leaves its values also to who joins
    espresso        METICULOUS unreachable    METICULOUS unreachable scale sensor  scale  -    sensor    -            -        weight       weight machine    -
    espresso        METICULOUS unreachable scale  METICULOUS unreachable      scale    -       machine   -            -        -            machine           -
    espresso        METICULOUS unreachable    METICULOUS scale                machine  -       machine   -            -        weight       machine           scale
    espresso        MOVE2 away                MOVE2 away thermometer          -        -       machine   thermometer  -        temperature  -                 -
    espresso        MOVE2 away                MOVE2 thermometer               -        -       machine   machine      -        pressure     pressure          thermometer
    espresso        METICULOUS away           METICULOUS away thermometer     machine  -       machine   thermometer  -        temperature  machine           -
    espresso        METICULOUS                METICULOUS away thermometer     machine  -       machine   -            -        -            machine           thermometer
    espresso        MOVE2 unreachable         MOVE2 unreachable thermometer    -       -       machine   thermometer  -        temperature  -                 -
    filter          METICULOUS unreachable    METICULOUS unreachable cells    scale    scale   machine   -            -        weight       machine           -
    espresso        SANREMO_YOU unreachable   SANREMO_YOU unreachable sensor thermometer  -  -  sensor   thermometer  machine  pressure     pressure machine  -

    a machine joins, or takes the place of the one before
    espresso        nothing                   METICULOUS                      -        -       -         -            -        -            -                 machine
    espresso        scale sensor              SANREMO_YOU scale sensor        scale    -       sensor    -            -        weight       weight            machine
    espresso        scale                     MOVE2 scale sensor thermometer  scale    -       sensor    thermometer  -        weight       weight            machine
    barista         scale                     SANREMO_YOU scale               scale    -       -         -            -        weight       weight            machine
    espresso        scale                     GAGGIMATE scale                 scale    -       -         -            -        weight       weight            -
    espresso        SANREMO_YOU scale         METICULOUS scale                scale    -       machine   machine      machine  weight       weight            machine
    espresso        SANREMO_YOU               METICULOUS                      -        -       machine   machine      machine  -            -                 machine

    a method of another style is chosen, and what is connected as well
    espresso        cells                     filter cells sensor             scale    -       sensor    -            -        weight       weight            -
    espresso        sensor                    filter sensor                   -        -       sensor    -            -        pressure     pressure          -
    espresso        SANREMO_YOU               filter SANREMO_YOU cells        scale    -       machine   machine      machine  weight       weight machine    -
    filter          cells                     espresso cells sensor           scale    scale   -         -            -        weight       -                 sensor
    filter          MOVE2                     espresso MOVE2 cells            scale    scale   machine   machine      -        weight       -                 -
  `)) {
    it(`${brew} that began with ${began}, now with ${now}`, () => {
      const held = sourcesOf(brewWith(brew, began));
      const chosen = /^(espresso|filter)/.exec(now)?.[0] ?? brew;
      expect(asRow(recordingSources(held, brewWith(chosen, now)))).toEqual(
        sources,
      );
    });
  }

  for (const { began, then, missing } of rowsOf(`
    began                   then                                             missing
    a machine is out of reach from the start on
    SANREMO_YOU away        SANREMO_YOU away                                 yes
    MOVE2 away              MOVE2 away                                       yes
    METICULOUS away scale   METICULOUS away scale                            yes
    MOVE2 away              nothing                                          yes

    it could not be reached, as shows only a moment after the start
    SANREMO_YOU             SANREMO_YOU unreachable                          yes

    it goes only in the brew
    SANREMO_YOU             SANREMO_YOU away                                 no
    MOVE2                   MOVE2 away                                       no
    METICULOUS scale        METICULOUS away scale                            no
    XENIA                   nothing                                          no

    it comes, and can go again
    MOVE2 away              MOVE2                                            no
    MOVE2 away              MOVE2, MOVE2 away                                no
    SANREMO_YOU             SANREMO_YOU unreachable, SANREMO_YOU, SANREMO_YOU away  no

    the brew has begun without one
    scale                   SANREMO_YOU away scale                           no
    GAGGIMATE away scale    GAGGIMATE away scale                             no
  `)) {
    it(`say ${missing} to whether the machine is missing of a brew that began with ${began}, then with ${then}`, () => {
      const last = then
        .split(', ')
        .reduce(
          (held, now) => recordingSources(held, brewWith('espresso', now)),
          sourcesOf(brewWith('espresso', began)),
        );
      expect(last.machineMissing).toBe(missing === 'yes');
    });
  }

  it('leave a gap for a device as well that joined after the start', () => {
    const scale = brewWith('espresso', 'scale');
    const joined = recordingSources(
      sourcesOf(scale),
      brewWith('espresso', 'scale sensor'),
    );
    expect(recordingSources(joined, scale).pressure).toBe('pressureSensor');
    expect(
      recordingSources(joined, brewWith('espresso', 'SANREMO_YOU')).pressure,
    ).toBe('pressureSensor');
  });

  it('do not go back to the temperature of the start once a thermometer measured in the place of the machine', () => {
    const away = brewWith('espresso', 'MOVE2 unreachable');
    const measured = recordingSources(
      sourcesOf(away),
      brewWith('espresso', 'MOVE2 unreachable thermometer'),
    );
    expect(measured.temperature).toBe('thermometer');
    for (const now of ['MOVE2', 'MOVE2 thermometer']) {
      const back = recordingSources(measured, brewWith('espresso', now));
      expect(back.temperature).withContext(now).toBe('thermometer');
    }
  });

  it('are again those of the start once everything is back, whatever method is chosen', () => {
    for (const brew of KINDS.flatMap(everythingFor)) {
      const start = sourcesOf(brew);
      for (const kind of KINDS) {
        const without = recordingSources(start, brewWith(kind, 'nothing'));
        expect(without.clock).toBeNull();
        const { espresso, barista } = brewWith(kind, 'nothing');
        const back: ConnectedForBrew = { ...brew, espresso, barista };
        expect(recordingSources(without, back)).toEqual(start);
        expect(recordingSources(start, back)).toEqual(start);
      }
    }
  });

  it('keep whoever delivers a value, and take none from a machine that joins', () => {
    for (const kind of KINDS) {
      for (const began of everythingFor(kind)) {
        const held = sourcesOf(began);
        for (const now of everythingFor(kind)) {
          const sources = recordingSources(held, now);
          const changed = VALUES.filter(
            (value) => sources[value] !== held[value],
          );
          expect(changed.filter((value) => held[value] !== null)).toEqual([]);
          expect(changed.map((value) => sources[value])).not.toContain(
            'machine',
          );
          expect(sources.machine).toBe(held.machine);
        }
      }
    }
  });

  it('say of a machine that it connected after the start', () => {
    const { unused } = recordingSources(
      sourcesOf(brewWith('espresso', 'nothing')),
      brewWith('espresso', 'XENIA'),
    );
    expect(unused).toEqual([{ device: 'machine', why: 'afterStart' }]);
  });
});

describe('what a brew shows of its sources', () => {
  const shown = (kind: string, connected: string): Suppliers =>
    suppliersInReach(sourcesOf(brewWith(kind, connected)));
  const NOBODY: Suppliers = {
    weight: null,
    secondWeight: null,
    pressure: null,
    temperature: null,
    water: null,
  };

  it('is every value that has a supplier', () => {
    expect(shown('filter', 'SANREMO_YOU cells')).toEqual({
      weight: 'scale',
      secondWeight: 'scale',
      pressure: 'machine',
      temperature: 'machine',
      water: 'machine',
    });
    expect(shown('espresso', 'nothing')).toEqual(NOBODY);
  });

  it('is nothing of a device that is away', () => {
    expect(shown('espresso', 'SANREMO_YOU away')).toEqual(NOBODY);
    expect(shown('filter', 'MOVE2 cells silent')).toEqual({
      ...NOBODY,
      pressure: 'machine',
      temperature: 'machine',
    });
    expect(shown('espresso', 'SANREMO_YOU away sensor thermometer')).toEqual({
      ...NOBODY,
      pressure: 'pressureSensor',
      temperature: 'thermometer',
    });
  });

  it('is something as soon as one device measures the brew, also while that is away', () => {
    for (const connected of [
      'scale',
      'scale silent',
      'sensor',
      'thermometer',
      'METICULOUS',
      'MOVE2 away',
    ]) {
      expect(somethingDelivers(sourcesOf(brewWith('espresso', connected))))
        .withContext(connected)
        .toBeTrue();
    }
    for (const connected of ['nothing', 'GAGGIMATE']) {
      expect(somethingDelivers(sourcesOf(brewWith('espresso', connected))))
        .withContext(connected)
        .toBeFalse();
    }
    expect(
      somethingDelivers(sourcesOf(brewWith('filter', 'sensor'))),
    ).toBeFalse();
  });
});
