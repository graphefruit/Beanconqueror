import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { bareBrewDriver } from './bare-brew-driver';
import {
  BrewSessionDriver,
  brewSessionDriver,
  BrewSetup,
  ENDS_WHEN_DRY,
} from './brew-session-driver';
import { RecordedScale } from './recorded-devices';

/** What is different from what a function that opens a brew says of it. */
type Different = Omit<Partial<BrewSetup>, 'mode' | 'style'>;

/** What close() tells of a brew: these lines, or whatever the matcher takes. */
type Unseen =
  | readonly (string | jasmine.AsymmetricMatcher<string>)[]
  | jasmine.AsymmetricMatcher<unknown>;

/**
 * The frame of the specs of whole brews. Each test of the surrounding describe
 * gets a driver of its own through `hand` and leaves its brew at the end. By
 * then nothing may have gone wrong without a word to the user, nor still go
 * on, unless the test is about that and says so with expectUnseen().
 *
 * What it hands out as test() is an it() for a case that needs nothing of a
 * form: that is played once more on a session that nobody shows.
 */
export function useBrewSession(hand: (driver: BrewSessionDriver) => void) {
  let driver: BrewSessionDriver;
  let unseen: Unseen;
  let isBare = false;

  beforeEach(() => {
    driver = isBare ? bareBrewDriver() : brewSessionDriver();
    unseen = [];
    hand(driver);
  });

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen, or still going on')
      .toEqual(unseen);
  });

  const expectUnseen = (what: Unseen) => {
    unseen = what;
  };
  const test = (what: string, play: () => Promise<void> | void) => {
    it(what, play);
    describe('without a form', () => {
      // Before all that opens the brew for the cases around it.
      beforeAll(() => (isBare = true));
      afterAll(() => (isBare = false));
      it(what, play);
    });
  };
  const own = () => driver;

  return { expectUnseen, test, ...waysToOpen(own), ...readings(own) };
}

/** What the specs open, most of them on a scale. */
function waysToOpen(driver: () => BrewSessionDriver) {
  const open = (setup: Pick<BrewSetup, 'mode'> & Different) =>
    driver().open({
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      scale: new RecordedScale(),
      settings: ENDS_WHEN_DRY,
      ...setup,
    });
  /** Opens the page of the barista mode. */
  const openBaristaMode = (setup: Different = {}) =>
    open({ mode: 'barista', ...setup });
  /** Opens the form for an espresso of 18 g, which ends once it is dry. */
  const openEspresso = (setup: Different = {}) =>
    open({ mode: 'form', dose: 18, ...setup });
  const startEspresso = async (setup: Different = {}) => {
    await openEspresso(setup);
    await driver().press('start');
  };
  /** As startEspresso(), but the shot is started at the machine: taps whatever the main button offers for that. */
  const awaitShot = async (setup: Different) => {
    await openEspresso(setup);
    await driver().press(driver().buttons().main);
  };
  /** Opens the form for a pour-over, which only a tap ends. */
  const openPourOver = (setup: Different = {}) =>
    driver().open({
      mode: 'form',
      style: PREPARATION_STYLE_TYPE.POUR_OVER,
      scale: new RecordedScale(),
      ...setup,
    });

  return {
    openBaristaMode,
    openEspresso,
    startEspresso,
    awaitShot,
    openPourOver,
  };
}

/** What the specs read most of a brew. */
function readings(driver: () => BrewSessionDriver) {
  const phase = () => driver().buttons().phase;
  /** What the machine got, with the time since the recording played last began. */
  const received = () => driver().result().toMachine;
  const commands = () => received().map(([, command]) => command);
  const pressures = () =>
    driver()
      .result()
      .flow.pressureFlow.map(({ actual_pressure }) => actual_pressure);
  const temperatures = () =>
    driver()
      .result()
      .flow.temperatureFlow.map(({ actual_temperature }) => actual_temperature);

  return { phase, received, commands, pressures, temperatures };
}
