import { weighed } from '../../../../brew-session/__tests__/brew-in-numbers';
import {
  TAKES_OVER_LAST,
  type BrewSessionDriver,
} from '../../../../brew-session/__tests__/brew-session-driver';
import {
  MeticulousStub,
  SanremoStub,
} from '../../../../brew-session/__tests__/machine-stubs';
import { RecordedScale } from '../../../../brew-session/__tests__/recorded-devices';
import { useBrewSession } from '../../../../brew-session/__tests__/use-brew-session';
import { XeniaStub } from '../../../../brew-session/__tests__/xenia-stub';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { IBrew } from '../../../../interfaces/brew/iBrew';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/** The values of a brew that devices write, and those that go with a run that is thrown away. */
type Field = keyof IBrew;

/** Each field of a brew has one writer, the form: the graph hands on what is measured and only reads the brew. */
describe('BrewBrewingGraphComponent beside the form', () => {
  let driver: BrewSessionDriver;
  const { openEspresso, openBaristaMode, expectUnseen } = useBrewSession(
    (own) => (driver = own),
  );
  let written: Set<string>;

  /** From now on the graph has a brew of its own hand, which notes what is written through it. */
  function watch(): void {
    const { graph } = driver as unknown as { graph: BrewBrewingGraphComponent };
    written = new Set();
    graph.data = new Proxy(graph.data, {
      set: (brew, field, value) => {
        written.add(String(field));
        return Reflect.set(brew, field, value);
      },
    });
  }

  const valuesOf = (...fields: Field[]) => {
    const { brew } = driver.result();
    return fields.map((field) => brew[field]);
  };
  const espresso = weighed(8, (second) => 2 * second);

  it('writes nothing in a brew with a scale and a machine, whose values the form has', async () => {
    await openEspresso({
      machine: new SanremoStub({ mode: SanremoYOUMode.LISTENING }),
      settings: TAKES_OVER_LAST,
      before: { coffee_first_drip_time: 7, coffee_blooming_time: 3 },
    });
    watch();
    await driver.press('waitForMachine');
    await driver.press('timer');
    await driver.play(espresso);
    await driver.press('finish');
    expect(
      valuesOf('brew_beverage_quantity', 'coffee_first_drip_time', 'brew_time'),
    ).toEqual([15.8, 1, 7]);

    await driver.press('reset');
    expect(
      valuesOf('brew_beverage_quantity', 'coffee_first_drip_time', 'brew_time'),
    ).toEqual([0, 0, 0]);
    expect([...written]).toEqual([]);
  });

  it('writes nothing where the machine tells what it is set to', async () => {
    await openEspresso({ machine: new XeniaStub({ celsius: 93.4 }) });
    watch();
    await driver.press('start');
    await driver.play(espresso);

    expect(valuesOf('brew_temperature')).toEqual([93.4]);
    expect([...written]).toEqual([]);
  });

  it('writes nothing where the machine names its shot and weighs it', async () => {
    await openEspresso({
      machine: new MeticulousStub({
        profiles: { morning: 'Morning' },
        chosen: 'morning',
      }),
    });
    watch();
    await driver.press('start');
    await driver.wait(35_000);

    expect(valuesOf('pressure_profile', 'brew_beverage_quantity')).toEqual([
      'Morning',
      36,
    ]);
    expect([...written]).toEqual([]);
  });

  it('writes nothing when somebody tares the scale with its button, or a stored brew is recorded anew', async () => {
    // Its file is not there, which has nothing to do with this.
    expectUnseen([jasmine.stringContaining('could not read the flow profile')]);
    const scale = new RecordedScale('scale', { twoCells: true });
    await driver.open({
      mode: 'edit',
      style: PREPARATION_STYLE_TYPE.POUR_OVER,
      scale,
      stored: { coffee_blooming_time: 3, flow_profile: 'brews/before.json' },
    });
    watch();
    await driver.press('reset');
    expect(valuesOf('coffee_blooming_time', 'flow_profile')).toEqual([0, '']);

    await driver.press('start');
    await driver.play(espresso);
    expect(valuesOf('brew_quantity')).toEqual([14]);
    scale.tareEvent.emit();
    expect(valuesOf('brew_quantity')).toEqual([0]);
    expect([...written]).toEqual([]);
  });

  it('writes nothing in a shot of the barista mode', async () => {
    const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
    await openBaristaMode({ machine });
    watch();
    machine.pressProgram(1);
    await driver.play(espresso);
    machine.endShot();
    await driver.wait(5000);

    expect(driver.result().shots.length).toBe(1);
    expect([...written]).toEqual([]);
  });
});
