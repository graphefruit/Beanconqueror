import { weighed } from '../../../../brew-session/__tests__/brew-in-numbers';
import {
  ENDS_WHEN_DRY,
  type BrewSessionDriver,
} from '../../../../brew-session/__tests__/brew-session-driver';
import { SanremoStub } from '../../../../brew-session/__tests__/machine-stubs';
import {
  RecordedPressure,
  RecordedScale,
} from '../../../../brew-session/__tests__/recorded-devices';
import stopAtWeight from '../../../../brew-session/__tests__/recordings/stop-at-weight.json';
import { useBrewSession } from '../../../../brew-session/__tests__/use-brew-session';

const WEIGHT = 'BREW_FLOW_WEIGHT';
const FLOW = 'A11Y.FLOW_RATE_TILE';
/** The brew stays in the form, where the tiles are. */
const IN_FORM = { bluetooth_scale_maximize_on_start_timer: false };

/**
 * Above the graph in a whole brew. Which values it has, and when they come, is in
 * brew-readings.characterization.spec.ts.
 */
describe('BrewBrewingGraphComponent live tiles', () => {
  let driver: BrewSessionDriver;
  const { startEspresso, openPourOver, openBaristaMode } = useBrewSession(
    (own) => (driver = own),
  );

  /** What the tile of that name says, line by line. */
  const tile = (name: string) => {
    const header = [
      ...document.querySelectorAll('.brew-information-panel ion-card-header'),
    ].find((one) => one.querySelector('.visually-hidden').textContent === name);
    return [...header.querySelectorAll('div')].map(({ textContent }) =>
      textContent.trim(),
    );
  };
  const espresso = weighed(8, (second) => 2 * second);

  it('show the weight with its ratio to the dose, and the flow with its average', async () => {
    await startEspresso({ settings: IN_FORM });
    await driver.wait(100);
    expect(tile(WEIGHT)).toEqual(['0 g', '(1 / ?)']);
    expect(tile(FLOW)).toEqual(['0 g/s', 'Ø 0 g/s']);

    await driver.play(espresso);
    expect(tile(WEIGHT)).toEqual(['15.8 g', '(1 / 0.88)']);
    const { averageFlow } = driver.reading();
    expect(averageFlow).toBeGreaterThan(1.5);
    expect(tile(FLOW)).toEqual(['2 g/s', `Ø ${averageFlow} g/s`]);
  });

  it('leave the ratio open without a dose', async () => {
    await startEspresso({ settings: IN_FORM, dose: undefined });
    await driver.play(espresso);

    expect(tile(WEIGHT)).toEqual(['15.8 g', '(1 / ?)']);
  });

  it('have the ratio of another dose with the next reading of any device', async () => {
    // This one says no more until something is poured again.
    const scale = new RecordedScale('scale', { onlyChanges: true });
    await startEspresso({
      scale,
      pressure: new RecordedPressure(),
      settings: IN_FORM,
    });
    scale.put({ brew: 36 });
    await driver.wait(500);
    expect(tile(WEIGHT)).toEqual(['36 g', '(1 / 2.00)']);

    await driver.enter('dose', '12');
    await driver.wait(200);
    expect(tile(WEIGHT)).toEqual(['36 g', '(1 / 3.00)']);
  });

  it('show the weight that has ended the brew, as the brew is stored with it', async () => {
    await startEspresso({
      machine: new SanremoStub({ stopAtWeight: 36 }),
      settings: IN_FORM,
    });
    await driver.play(stopAtWeight);

    expect(driver.buttons().phase).toBe('done');
    expect(driver.result().brew.brew_beverage_quantity).toBe(34.3);
    expect(tile(WEIGHT)[0]).toBe('34.3 g');
  });

  it('keep the coffee where the brew ends as its cup is lifted', async () => {
    const scale = new RecordedScale();
    await startEspresso({
      scale,
      settings: { ...ENDS_WHEN_DRY, ...IN_FORM },
    });
    await driver.play(weighed(12, (second) => 2 * second));
    const flow = tile(FLOW);
    scale.put({ vessel: -200 });
    await driver.wait(500);

    expect(driver.buttons().phase).toBe('done');
    expect(driver.result().brew.brew_beverage_quantity).toBe(23.8);
    expect(tile(WEIGHT)[0]).toBe('23.8 g');
    expect(tile(FLOW)).toEqual(flow);
  });

  it('keep the last weight where it is while the scale is away', async () => {
    await startEspresso({
      pressure: new RecordedPressure(),
      settings: IN_FORM,
    });
    await driver.play(espresso);
    await driver.disconnectScale();
    await driver.wait(2000);

    expect(driver.reading().weight).toBeUndefined();
    expect(tile(WEIGHT)).toEqual(['15.8 g', '(1 / 0.88)']);
  });

  it('show the second cell of a scale below the first one', async () => {
    const scale = new RecordedScale('scale', { twoCells: true });
    await openPourOver({ scale, settings: IN_FORM });
    await driver.press('start');
    scale.put({ secondCell: 12 });
    await driver.play(espresso, { to: 3000 });

    expect(tile(WEIGHT)).toEqual(['5.8 g', '12 g', '(1 / ?)']);
    expect(tile(FLOW)).toEqual([
      '2 g/s',
      jasmine.stringMatching(/^Ø [\d.]+ g\/s$/),
      jasmine.stringMatching(/^[\d.]+ g\/s$/),
    ]);
  });

  it('show pressure and temperature with their unit', async () => {
    await startEspresso({
      machine: new SanremoStub({ bar: () => 9 }),
      settings: IN_FORM,
    });
    await driver.wait(2000);

    expect(tile('BREW_PRESSURE_FLOW')).toEqual(['9 bar']);
    expect(tile('BREW_TEMPERATURE_REALTIME')).toEqual(['93 °C']);
  });

  it('have no weight in the barista mode before somebody opens the graph there', async () => {
    const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
    // Its coffee comes only once the machine shows the shot, with which the scale is tared.
    const shot = weighed(4, (second) => Math.max(0, second - 1));
    await openBaristaMode({ machine });
    machine.pressProgram(1);
    await driver.play(shot, { to: 3000 });
    expect(tile(WEIGHT)[0]).toBe('? g');

    document
      .querySelector<HTMLElement>(
        'ion-button:has(ion-icon[name=chevron-expand-outline])',
      )
      .click();
    await driver.play(shot, { from: 3000 });
    expect(tile(WEIGHT)[0]).toBe('2.9 g');
  });
});
