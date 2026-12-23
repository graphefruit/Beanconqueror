import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BleScale } from './ble-scales';
import { BrewSessionDriver, BrewSetup } from './brew-session-driver';
import { NearbyDevices } from './phone-bluetooth';
import { useBrewSession } from './use-brew-session';

/** useBrewSession() for specs of brews with devices that speak through their real drivers. */
export function useBrewWithDevices(hand: (driver: BrewSessionDriver) => void) {
  let driver: BrewSessionDriver;
  const session = useBrewSession((own) => {
    driver = own;
    hand(own);
  });

  /** Opens the form of a pour-over with these devices around; `setup` says what is different. */
  const openWith = (devices: NearbyDevices, setup: Partial<BrewSetup> = {}) =>
    driver.open({
      mode: 'form',
      style: PREPARATION_STYLE_TYPE.POUR_OVER,
      devices,
      ...setup,
    });
  /** The same with a scale, on which a cup of 250 g stands then. */
  const openWithCup = async (
    scale: BleScale,
    setup: Partial<BrewSetup> = {},
  ) => {
    await openWith({ scale }, setup);
    scale.put({ vessel: 250 });
    await driver.wait(300);
  };
  const weights = () =>
    driver.result().flow.weight.map(({ actual_weight }) => actual_weight);

  return { ...session, openWith, openWithCup, weights };
}
