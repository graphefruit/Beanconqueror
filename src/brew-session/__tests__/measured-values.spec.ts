import { MeasuredValues } from '../measured-values';

/** What of it is stored with a brew, and when it goes, is in the specs of whole brews. */
describe('What devices have measured of a brew', () => {
  let brew: { seconds: number; runs: boolean; awaitsShot: boolean };
  let values: MeasuredValues;

  beforeEach(() => {
    brew = { seconds: 0, runs: true, awaitsShot: false };
    values = new MeasuredValues({
      seconds: () => brew.seconds,
      runs: () => brew.runs,
      awaitsShot: () => brew.awaitsShot,
    });
  });

  const weigh = (...grams: number[]) =>
    grams.forEach((each) => values.weighed('beverage', each));

  it('are the amounts to a tenth of a gram, water in and beverage out', () => {
    brew.runs = false;
    values.weighed('water', 250.04);
    weigh(36.16);

    expect(values.measured()).toEqual({ water: 250, beverage: 36.2 });
  });

  it('leave an amount as it was while the scale is empty, and in the wait for the machine', () => {
    weigh(0, -84, undefined);
    brew.awaitsShot = true;
    weigh(84);

    expect(values.measured()).toEqual({});
  });

  it('have the time of the brew once that has stopped, with all else by then, and none while it runs', () => {
    weigh(35, 35.8);
    values.stopped({ seconds: 27, milliseconds: 0 });
    expect(values.measured()).toEqual({
      beverage: 35.8,
      time: { seconds: 27, milliseconds: 0 },
    });

    values.resumed();
    expect(values.measured()).toEqual({ beverage: 35.8 });
  });

  describe('once somebody has tared the scale with its button', () => {
    it('count from 0 g again, for a view at once', () => {
      weigh(14, 14.2);
      values.tared('beverage');
      expect(values.measured()).toEqual({ beverage: 0 });

      brew.seconds = 1;
      weigh(0.4);
      expect(values.measured()).toEqual({ beverage: 0.4 });
    });

    it('have no amount that was not weighed before', () => {
      weigh(14);
      values.tared('water');
      expect(values.measured()).toEqual({ beverage: 14 });
    });
  });

  describe('for a view', () => {
    it('change once a second at most while the clock runs, and with the first value of a second', () => {
      weigh(10);
      const { measured } = values;
      const first = measured();
      expect(first).toEqual({ beverage: 10 });

      weigh(10.2, 10.4);
      values.take({ temperature: 93 });
      expect(measured()).toBe(first);

      brew.seconds = 1;
      weigh(10.6);
      expect(measured()).toEqual({ beverage: 10.6, temperature: 93 });
    });

    it('have an amount that comes once a second at once, also after another value in between', () => {
      weigh(2);
      values.take({ temperature: 93 });
      for (const [seconds, beverage] of [
        [1, 4],
        [2, 6],
        [3, 8],
      ]) {
        brew.seconds = seconds;
        values.ticked();
        weigh(beverage);
        expect(values.measured()).toEqual({ beverage, temperature: 93 });
      }
    });

    it('come two seconds later at the latest where no other value follows', () => {
      weigh(10, 10.2);
      for (const [seconds, beverage] of [
        [1, 10],
        [2, 10.2],
        [3, 10.2],
      ]) {
        brew.seconds = seconds;
        values.ticked();
        expect(values.measured()).toEqual({ beverage });
      }
    });

    it('are whole once the brew has stopped, and follow at once from then on', () => {
      weigh(35, 35.4);
      brew.runs = false;
      values.tell();
      expect(values.measured()).toEqual({ beverage: 35.4 });

      weigh(35.6, 35.8);
      expect(values.measured()).toEqual({ beverage: 35.8 });
    });

    it('stay the same object while nothing else is measured', () => {
      weigh(36);
      const before = values.measured();
      for (const seconds of [1, 2, 3, 4]) {
        brew.seconds = seconds;
        weigh(36);
        values.ticked();
      }
      values.tell();

      expect(values.measured()).toBe(before);
    });
  });

  it('are gone with the recording, also those that a view does not have yet', () => {
    weigh(10, 10.2);
    values.clear();
    expect(values.measured()).toEqual({});

    brew.seconds = 5;
    values.ticked();
    values.tell();
    expect(values.measured()).toEqual({});

    values.take({ profile: 'Bloom' });
    expect(values.measured()).toEqual({ profile: 'Bloom' });
  });
});
