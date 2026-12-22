import { BrewSessionDriver, brewSessionDriver } from './brew-session-driver';

/**
 * Hands every test a driver, and leaves its brew at the end. By then nothing
 * may have gone wrong without a word, nor may anything go on, unless
 * `leftBehind` names it.
 */
export function withDriver(
  use: (driver: BrewSessionDriver) => void,
  leftBehind: () => string[] | jasmine.ArrayContaining<string> = () => [],
): void {
  let driver: BrewSessionDriver;

  beforeEach(() => {
    driver = brewSessionDriver();
    use(driver);
  });

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen, or still going on')
      .toEqual(leftBehind());
  });
}
