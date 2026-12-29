import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { pressed, weighed } from './brew-in-numbers';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import { SanremoStub } from './machine-stubs';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';

/** What a cup weighs that stands on the scale. */
const CUP = 84;

/** What a view reads of a brew: one object for each reading of a device. */
describe('The readings of a brew', () => {
  let driver: BrewSessionDriver;
  let scale: RecordedScale;
  const { test, openEspresso, startEspresso, awaitShot, openPourOver } =
    useBrewSession((own) => (driver = own));

  beforeEach(() => {
    scale = new RecordedScale();
  });

  /** An espresso of 2 g a second, with `more` devices beside the scale. */
  const pour = (from: number, to: number, more = {}) =>
    driver.play(
      { ...weighed(60, (second) => 2 * second), ...more },
      { from, to },
    );
  const weightNow = () => {
    const { weight, counted } = driver.reading();
    return { weight, counted };
  };

  test('come once for each that a device sends, and once for each full second', async () => {
    await startEspresso({ scale, pressure: new RecordedPressure() });
    const before = driver.readings().length;
    await pour(
      0,
      5000,
      pressed(60, () => 9),
    );

    const readings = driver.readings().slice(before);
    const { weight, pressureFlow } = driver.result().flow;
    expect(weight.length).toBe(50);
    expect(readings.length).toBe(weight.length + pressureFlow.length + 5);
    expect(readings.at(-1)).toEqual({
      seconds: 5,
      weight: 9.8,
      counted: 9.8,
      flow: 2,
      averageFlow: jasmine.any(Number),
      pressure: 9,
      onScale: 9.8,
    });
    expect(driver.reading()).toEqual(readings.at(-1));
  });

  test('have both cells of a scale', async () => {
    scale = new RecordedScale('scale', { twoCells: true });
    await openPourOver({ scale });
    await driver.press('start');
    scale.put({ secondCell: 12 });
    await pour(0, 3000);

    const { weight, secondWeight, secondFlow } = driver.reading();
    expect({ weight, secondWeight }).toEqual({ weight: 5.8, secondWeight: 12 });
    expect(secondFlow).toBeGreaterThanOrEqual(0);
  });

  test('come with all values of a machine at once', async () => {
    const machine = new SanremoStub({ bar: () => 9 });
    await startEspresso({ machine, scale: undefined });
    await driver.wait(3000);

    const measured = driver
      .readings()
      .filter(({ pressure }) => pressure !== undefined);
    expect(measured.length).toBeGreaterThan(5);
    expect(measured.every(({ temperature }) => temperature > 0)).toBeTrue();
  });

  test('lack what a machine measures as long as it is out of reach', async () => {
    const machine = new SanremoStub({ bar: () => 9 });
    await startEspresso({ machine, scale });
    await pour(0, 3000);
    expect(driver.reading().pressure).toBe(9);

    machine.dropSocket();
    await pour(3000, 9000);
    const { pressure, temperature, weight } = driver.reading();
    expect({ pressure, temperature }).toEqual({
      pressure: undefined,
      temperature: undefined,
    });
    expect(weight).toBe(17.8);
  });

  test('have nothing of a brew that was reset, which sets its scale back', async () => {
    await startEspresso({ scale, pressure: new RecordedPressure() });
    await pour(
      0,
      5000,
      pressed(60, () => 9),
    );
    await driver.press('finish');
    await driver.press('reset');

    expect(driver.reading()).toEqual({
      seconds: 0,
      weight: 0,
      flow: 0,
      averageFlow: 0,
      onScale: 0,
    });
  });

  test('come no more once the brew is left, whatever the devices send', async () => {
    await startEspresso({ scale });
    await pour(0, 3000);
    await driver.leave();
    const { length } = driver.readings();
    await pour(3000, 9000);

    expect(driver.readings().length).toBe(length);
  });

  describe('as the brew counts its weight', () => {
    test('have none before the start, whatever stands on the scale', async () => {
      await openEspresso({ scale });
      scale.put({ vessel: CUP });
      await driver.wait(300);

      expect(weightNow()).toEqual({ weight: CUP, counted: undefined });
      expect(driver.reading().onScale).toBe(CUP);
    });

    test('have none in the wait for the machine, but from its shot on', async () => {
      const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await awaitShot({ machine, scale });
      scale.put({ vessel: CUP });
      await driver.wait(2000);
      expect(weightNow()).toEqual({ weight: CUP, counted: undefined });

      machine.pressProgram(1);
      await driver.wait(2000);
      const { weight, counted } = weightNow();
      expect(counted).withContext('taken by the brew').toBeDefined();
      expect(counted).toBe(weight);
    });

    it('stand still while the scale is ignored', async () => {
      await startEspresso({
        scale,
        settings: {
          ...ENDS_WHEN_DRY,
          bluetooth_scale_ignore_weight_button_active: true,
        },
      });
      await pour(0, 5000);
      await driver.press('ignore');
      const { counted: before } = weightNow();
      await pour(5100, 8000);

      expect(weightNow()).toEqual({ weight: 15.8, counted: before });
    });

    test('keep the coffee when its cup is lifted', async () => {
      scale.put({ vessel: CUP });
      await startEspresso({ scale });
      await pour(0, 8000);
      scale.put({ vessel: 0, brew: 0 });
      await driver.wait(500);

      expect(weightNow()).toEqual({ weight: -CUP, counted: 15.8 });
    });

    test('have none while the scale is away, and go on once it sends something', async () => {
      await startEspresso({ scale });
      await pour(0, 5000);
      await driver.disconnectScale();
      await driver.wait(1000);
      expect(driver.reading()).toEqual({ seconds: 6 });

      const back = scale.connectedAgain();
      await driver.connectScale(back);
      expect(driver.reading()).toEqual({ seconds: 6 });
      await pour(6000, 8000);
      expect(weightNow()).toEqual({ weight: 15.8, counted: 15.8 });
    });

    for (const { what, settings } of [
      { what: 'its machine was stopped at it', settings: {} },
      { what: 'its coffee is dry', settings: ENDS_WHEN_DRY },
    ]) {
      test(`have the very weight that ends the brew, as ${what}`, async () => {
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await startEspresso({ machine, scale, settings });
        await driver.play(stopAtWeight);

        const { brew, flow } = driver.result();
        expect(driver.buttons().phase).toBe('done');
        const last = flow.weight.at(-1).actual_weight;
        expect(brew.brew_beverage_quantity).toBe(last);
        expect(weightNow()).toEqual({ weight: last, counted: last });
        expect(driver.readings().at(-1))
          .withContext('told last')
          .toEqual(jasmine.objectContaining({ weight: last, counted: last }));
      });
    }

    test('keep it after "Done", and lose it with the reset', async () => {
      await startEspresso({ scale });
      await pour(0, 8000);
      await driver.press('finish');
      expect(weightNow().counted).toBe(15.8);

      await driver.press('reset');
      expect(weightNow().counted).toBeUndefined();
    });
  });
});
