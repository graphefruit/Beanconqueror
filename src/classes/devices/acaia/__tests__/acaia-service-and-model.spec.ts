/**
 * How the Acaia driver picks its service (from the discovered characteristics, in the
 * module's table order, never from the name) and its model rules (from the advertised
 * name, with fallback rules when the name is missing or unknown).
 */
import {
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { Characteristic, Property } from '../../ble.types';
import { DecentScale } from '../../decentScale';
import { EspressiScale } from '../../espressiScale';
import { LunarScale } from '../../lunarScale';
import { AcaiaScale, EventType } from '../acaia';
import { sameUuid, ScaleService } from '../open-protocol';
import modelVectors from '../open-protocol/__tests__/vectors/models.json';
import {
  AcaiaHarness,
  characteristicsOf,
  DEVICE_ID,
  eventFrame,
  GRAMS_UNIT,
  HarnessOptions,
  ISSC_SERVICE,
  KEY,
  keyItem,
  LEGACY_SERVICE,
  NAMES,
  OUNCES_UNIT,
  ST_SERVICE,
  statusFrame,
  timerItem,
  timerMessage,
  weightFrame,
  weightItem,
} from './acaia-test-kit';

/** The old 5-character prefixes, still accepted so no scale found today is lost. */
const OLD_PREFIXES = ['ACAIA', 'LUNAR', 'PYXIS', 'PROCH', 'PEARL', 'CINCO'];

interface ModelVector {
  readonly name: string;
  readonly model: string | null;
  readonly heartbeat: boolean;
  readonly timer: boolean;
}

const MODEL_CASES: readonly ModelVector[] = modelVectors.cases;

describe('AcaiaScale service and model', () => {
  let h: AcaiaHarness | null;

  beforeEach(() => {
    installFakeClock();
    h = null;
  });

  afterEach(() => {
    h?.dispose();
    discardPendingTimers();
    uninstallFakeClock();
  });

  async function connected(options: HarnessOptions): Promise<AcaiaHarness> {
    h = new AcaiaHarness(options);
    return h.connect();
  }

  /** Connects a scale with these characteristics. */
  function chosenService(
    characteristics: Characteristic[],
    name: string = NAMES.LUNAR,
  ): Promise<AcaiaHarness> {
    return connected({ name, characteristics });
  }

  /** Checks notifications started, and the first write went, on `set`. */
  function expectChosen(scale: AcaiaHarness, set: ScaleService): void {
    const start = scale.ble.calls.find(
      (call) => call.method === 'startNotification',
    );
    const write = scale.ble.writes[0];
    expect(sameUuid(start?.service, set.service))
      .withContext(`notification service ${start?.service}`)
      .toBe(true);
    expect(sameUuid(start?.characteristic, set.notify))
      .withContext(`notify characteristic ${start?.characteristic}`)
      .toBe(true);
    expect(sameUuid(write?.service, set.service))
      .withContext(`write service ${write?.service}`)
      .toBe(true);
    expect(sameUuid(write?.characteristic, set.write))
      .withContext(`write characteristic ${write?.characteristic}`)
      .toBe(true);
  }

  describe('service selection', () => {
    for (const [title, set] of [
      ['1820 / 2A80', LEGACY_SERVICE],
      ['49535343 (ISSC)', ISSC_SERVICE],
      ['FE40 (ST)', ST_SERVICE],
    ] as const) {
      it(`selects ${title} from the short or table form of its UUIDs`, async () => {
        expectChosen(await chosenService(characteristicsOf(set, 'short')), set);
      });

      it(`selects ${title} from the lowercase 128-bit form of its UUIDs`, async () => {
        expectChosen(await chosenService(characteristicsOf(set, 'long')), set);
      });
    }

    it('takes the first service of the table when the scale offers several, whatever the discovery order', async () => {
      // Arrange: ST listed first, ISSC second; the table has ISSC before ST.
      const characteristics = [
        ...characteristicsOf(ST_SERVICE),
        ...characteristicsOf(ISSC_SERVICE),
      ];

      // Act & Assert
      expectChosen(await chosenService(characteristics), ISSC_SERVICE);
    });

    it('prefers 1820 over ISSC, as the table lists it first', async () => {
      const characteristics = [
        ...characteristicsOf(ISSC_SERVICE),
        ...characteristicsOf(LEGACY_SERVICE, 'short'),
      ];

      expectChosen(await chosenService(characteristics), LEGACY_SERVICE);
    });

    it('skips a service whose write characteristic is missing', async () => {
      // Arrange: ISSC only has its notify characteristic.
      const characteristics = [
        characteristicsOf(ISSC_SERVICE)[0],
        ...characteristicsOf(ST_SERVICE),
      ];

      // Act & Assert
      expectChosen(await chosenService(characteristics), ST_SERVICE);
    });

    it('never chooses the service from the name', async () => {
      expectChosen(
        await chosenService(characteristicsOf(LEGACY_SERVICE), NAMES.PYXIS2),
        LEGACY_SERVICE,
      );
      h?.dispose();
      discardPendingTimers();
      expectChosen(
        await chosenService(characteristicsOf(ST_SERVICE), NAMES.PEARL),
        ST_SERVICE,
      );
    });

    it('throws in the constructor when no service matches', () => {
      expect(() => new AcaiaScale(DEVICE_ID, [], NAMES.PYXIS2)).toThrow();
      expect(
        () =>
          new AcaiaScale(
            DEVICE_ID,
            [
              {
                service: 'fff0',
                characteristic: 'fff4',
                properties: [Property.NOTIFY, Property.WRITE],
              },
            ],
            NAMES.LUNAR,
          ),
      ).toThrow();
    });

    it('throws when the characteristics are reported under another service', () => {
      // FE42 / FE41 listed under the ISSC service UUID match neither set.
      const characteristics = characteristicsOf(ST_SERVICE).map((char) => ({
        ...char,
        service: ISSC_SERVICE.service,
      }));

      expect(
        () => new AcaiaScale(DEVICE_ID, characteristics, NAMES.PYXIS2),
      ).toThrow();
    });
  });

  describe('LunarScale.test and the name rules, for every name of models.json', () => {
    for (const vector of MODEL_CASES) {
      const accepted =
        vector.model !== null || OLD_PREFIXES.includes(vector.name.slice(0, 5));

      it(`${JSON.stringify(vector.name)}: ${accepted ? 'found' : 'not found'}`, () => {
        expect(!!LunarScale.test({ name: vector.name })).toBe(accepted);
      });

      const heartbeatFirst = vector.model === null || vector.heartbeat;

      it(`${JSON.stringify(vector.name)}: heartbeat ${heartbeatFirst ? 'first' : 'after the notification request'}, timer commands ${vector.model === null ? 'true (fallback)' : vector.timer}`, async () => {
        // Arrange
        const scale = await connected({ name: vector.name });
        await scale.at(50);
        await scale.send(weightFrame(0));

        // Act
        scale.scale.startTimer();
        await scale.at(600);

        // Assert: every scale gets the heartbeat, first when its rules ask for it (a
        // PROCHBT name, the fallback rules), else once identify and the notification
        // request are written (AcaiaScale.startSequence); the fallback rules for an
        // unknown name have a timer.
        expect(scale.writeNames().slice(0, 3)).toEqual(
          heartbeatFirst
            ? ['heartbeat', 'identify', 'notification request']
            : ['identify', 'notification request', 'heartbeat'],
        );
        const timer = vector.model === null ? true : vector.timer;
        expect(scale.timerWrites().length).toBe(timer ? 1 : 0);
      });
    }

    it('finds no other driver for any name it accepts (Decent and Espressi are tested first)', () => {
      const names = [
        ...MODEL_CASES.map((vector) => vector.name),
        'ACAIA123',
        'LUNAR123',
      ].filter((name) => LunarScale.test({ name }));

      for (const name of names) {
        expect(!!DecentScale.test({ name })).withContext(name).toBe(false);
        expect(!!EspressiScale.test({ name })).withContext(name).toBe(false);
      }
    });

    for (const [name, accepted] of [
      [undefined, false],
      ['', false],
      ['ACAIA123', true],
      ['LUNAR123', true],
      // The old prefixes stay case-sensitive, as today.
      ['acaia123', false],
    ] as const) {
      it(`LunarScale.test with the name ${JSON.stringify(name)} is ${accepted}`, () => {
        expect(!!LunarScale.test({ name })).toBe(accepted);
      });
    }
  });

  describe('fallback rules, for a missing or unknown name', () => {
    for (const name of [undefined, NAMES.UNKNOWN, '']) {
      describe(`name ${JSON.stringify(name)}`, () => {
        async function live(): Promise<AcaiaHarness> {
          const scale = await connected({
            name,
            characteristics: characteristicsOf(LEGACY_SERVICE),
          });
          await scale.at(50);
          await scale.send(weightFrame(0));
          scale.events.length = 0;
          return scale;
        }

        it('builds and connects without throwing, and sends the heartbeat at t0 and then every 2 s', async () => {
          // Act
          const scale = await live();
          await scale.keepAliveUntil(4500);

          // Assert: first, before identify, as for a PROCHBT name.
          expect(
            scale.writeLog().filter(([, write]) => write === 'heartbeat'),
          ).toEqual([
            [0, 'heartbeat'],
            [2000, 'heartbeat'],
            [4000, 'heartbeat'],
          ]);
          expect(scale.writeNames().slice(0, 2)).toEqual([
            'heartbeat',
            'identify',
          ]);
        });

        it('has a timer, and starts without a reset after a stop', async () => {
          const scale = await live();
          scale.scale.stopTimer();
          await scale.at(1000);

          scale.scale.startTimer();
          await scale.at(1500);

          expect(scale.timerWrites().map(([, write]) => write)).toEqual([
            'timer stop #0',
            'timer start #1',
          ]);
        });

        it('reads the status unit at offset 2', async () => {
          const scale = await live();

          await scale.send(statusFrame(60, 2, OUNCES_UNIT));
          await scale.send(statusFrame(61, 4, OUNCES_UNIT));

          expect(scale.eventsOf(EventType.SETTINGS)).toEqual([
            [EventType.SETTINGS, { battery: 60, units: 'ounces' }],
            [EventType.SETTINGS, { battery: 61, units: 'grams' }],
          ]);
        });

        it('takes the decimals from the weight item and reads a 3-byte timer item', async () => {
          const scale = await live();

          await scale.send(eventFrame(timerItem(0, 5, 3), weightItem(3625, 2)));
          await scale.send(
            eventFrame(
              keyItem(KEY.STOP),
              timerItem(0, 5, 3),
              weightItem(362, 1),
            ),
          );

          expect(scale.weights()).toEqual([36.25, 36.2]);
        });

        it('ignores timer messages', async () => {
          const scale = await live();

          await scale.send(timerMessage('running'));
          await scale.send(timerMessage('stopped'));

          expect(scale.events).toEqual([]);
        });
      });
    }

    it('reads grams at offset 2 as grams', async () => {
      const scale = await connected({ name: NAMES.UNKNOWN });
      await scale.send(statusFrame(50, 2, GRAMS_UNIT));

      expect(scale.eventsOf(EventType.SETTINGS)).toEqual([
        [EventType.SETTINGS, { battery: 50, units: 'grams' }],
      ]);
    });
  });
});
