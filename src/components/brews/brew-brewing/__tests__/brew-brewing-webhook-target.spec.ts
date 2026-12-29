import {
  TAKES_OVER_LAST,
  type BrewSessionDriver,
} from '../../../../brew-session/__tests__/brew-session-driver';
import { SanremoStub } from '../../../../brew-session/__tests__/machine-stubs';
import { importedMachineStub } from '../../../../brew-session/__tests__/silent-machine-stubs';
import { useBrewSession } from '../../../../brew-session/__tests__/use-brew-session';
import { Settings } from '../../../../classes/settings/settings';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { ISettings } from '../../../../interfaces/settings/iSettings';

/** The default target weight of the webhook fills the weight of a new brew. */
describe('BrewBrewingComponent prefill of the webhook', () => {
  let driver: BrewSessionDriver;
  const { openEspresso, openBaristaMode } = useBrewSession(
    (own) => (driver = own),
  );
  const webhook: Partial<ISettings> = {
    brew_by_weight_webhook: Object.assign(
      new Settings().brew_by_weight_webhook,
      {
        active: true,
        url: 'https://example.org/stop',
        defaultTargetWeight: 36,
      },
    ),
  };
  const weight = () => driver.result().brew.brew_beverage_quantity;

  it('fills the weight of a new brew', async () => {
    await openEspresso({ settings: webhook });
    expect(weight()).toBe(36);
  });

  it('leaves the barista mode alone', async () => {
    await openBaristaMode({ machine: new SanremoStub(), settings: webhook });
    expect(weight()).toBe(0);
  });

  it('keeps the weight that a new brew takes over from the last one', async () => {
    await openEspresso({
      settings: { ...TAKES_OVER_LAST, ...webhook },
      before: { brew_beverage_quantity: 38.5 },
    });
    expect(weight()).toBe(38.5);
  });

  it('leaves the weight of an edited brew as it was, also none', async () => {
    await driver.open({
      mode: 'edit',
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      stored: { brew_beverage_quantity: 0 },
      settings: webhook,
    });
    expect(weight()).toBe(0);
  });

  for (const type of ['GAGGIMATE', 'GAGGIUINO'] as const) {
    it(`fills the weight for a ${type}, whose shot only the webhook stops`, async () => {
      await openEspresso({
        machine: importedMachineStub(type),
        settings: webhook,
      });
      expect(weight()).toBe(36);
    });
  }

  it('fills it while a machine whose shots are only imported has not answered yet', async () => {
    const machine = importedMachineStub('GAGGIMATE');
    machine.answersAfter = 5000;
    await openEspresso({ machine, unanswered: true, settings: webhook });
    expect(weight()).toBe(36);
  });

  it('leaves a brew alone whose machine the app stops', async () => {
    await openEspresso({
      machine: new SanremoStub({ stopAtWeight: 30 }),
      settings: webhook,
    });
    expect(weight()).toBe(0);
  });

  it('fills it once a machine that the app does not stop has answered', async () => {
    await openEspresso({
      machine: new SanremoStub({ mode: SanremoYOUMode.LISTENING }),
      settings: webhook,
    });
    expect(weight()).toBe(36);
  });
});
