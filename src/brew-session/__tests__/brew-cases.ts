import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import {
  BrewSessionDriver,
  brewSessionDriver,
  BrewSetup,
  ENDS_WHEN_DRY,
} from './brew-session-driver';
import { RecordedScale } from './recorded-devices';

type Different = Omit<Partial<BrewSetup>, 'mode' | 'style'>;

/**
 * Hands each case of the surrounding describe a driver of its own. A case also
 * fails when something went wrong without a word to the user, or still goes on
 * a few seconds after its brew was left. Returned is what the case expects in
 * the log, which is nothing unless it adds to it.
 */
export function useBrewDriver(
  hand: (driver: BrewSessionDriver) => void,
): string[] {
  const logged: string[] = [];
  let driver: BrewSessionDriver;

  beforeEach(() => {
    logged.length = 0;
    driver = brewSessionDriver();
    hand(driver);
  });

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen, or still going on')
      .toEqual(logged);
  });

  return logged;
}

/** An espresso of 18 g on a scale, which ends once it is dry; `different` says what is not so. */
export function anEspresso(different: Different = {}): BrewSetup {
  return {
    mode: 'form',
    style: PREPARATION_STYLE_TYPE.ESPRESSO,
    scale: new RecordedScale(),
    settings: ENDS_WHEN_DRY,
    dose: 18,
    ...different,
  };
}

/** A pour-over on a scale, which only a tap ends; `different` says what is not so. */
export function aPourOver(different: Different = {}): BrewSetup {
  return {
    mode: 'form',
    style: PREPARATION_STYLE_TYPE.POUR_OVER,
    scale: new RecordedScale(),
    ...different,
  };
}
