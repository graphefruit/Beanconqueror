import {
  flowReading,
  READING_INTERVAL_MS,
  readingDelay,
  refractometerReading,
  sameWeight,
  weightReading,
} from '../device-reading-rules';

const event = {
  actual: 18.4,
  old: 18.2,
  smoothed: 18.3,
  oldSmoothed: 18.1,
  notMutatedWeight: 9.2,
  stable: true,
};

describe('device reading rules', () => {
  it('keeps of a weight what is shown', () => {
    expect(weightReading(event)).toEqual({ actual: 18.4, stable: true });
  });

  it('takes a repeated weight as the same, a change of value or stability not', () => {
    const weight = { actual: 18.4, stable: false };
    expect(sameWeight(weight, { actual: 18.4, stable: false })).toBeTrue();
    expect(sameWeight(weight, { actual: 18.5, stable: false })).toBeFalse();
    expect(sameWeight(weight, { actual: 18.4, stable: true })).toBeFalse();
  });

  it('keeps the time of a flow reading as a number', () => {
    const date = new Date('2026-11-28T10:00:00.250Z');
    expect(flowReading({ ...event, date })).toEqual({
      actual: 18.4,
      stable: true,
      smoothed: 18.3,
      time: date.getTime(),
    });
  });

  it('copies a refractometer result, which the device changes in place', () => {
    const reading = { tds: 1.35, temp: 24 };
    const copy = refractometerReading(reading);
    reading.tds = 1.4;
    expect(copy).toEqual({ tds: 1.35, temp: 24 });
  });

  it('waits for the rest of the interval since the last write', () => {
    expect(readingDelay(Number.NEGATIVE_INFINITY, 1000)).toBe(0);
    expect(readingDelay(1000, 1000)).toBe(READING_INTERVAL_MS);
    expect(readingDelay(1000, 1040)).toBe(READING_INTERVAL_MS - 40);
    expect(readingDelay(1000, 1000 + READING_INTERVAL_MS)).toBe(0);
    expect(readingDelay(1000, 5000)).toBe(0);
  });
});
