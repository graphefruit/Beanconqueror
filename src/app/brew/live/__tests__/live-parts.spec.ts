import { NO_SUPPLIERS } from '../../../../test-utils/no-suppliers';
import { livePartsOf, type LivePartsFacts } from '../live-parts';

describe('what a live view consists of', () => {
  const partsOf = (facts: Partial<LivePartsFacts>) =>
    livePartsOf({
      suppliers: NO_SUPPLIERS,
      hasCurve: false,
      importsCurve: false,
      graphOnly: false,
      ...facts,
    });

  it('is the clock alone where nothing is drawn, whatever was put away', () => {
    expect(partsOf({})).toBe('clock');
    expect(partsOf({ graphOnly: true })).toBe('clock');
  });

  it('is numbers and chart as soon as a device measures the brew', () => {
    for (const suppliers of [
      { ...NO_SUPPLIERS, weight: 'scale' },
      { ...NO_SUPPLIERS, pressure: 'pressureSensor' },
      { ...NO_SUPPLIERS, temperature: 'machine' },
    ] as const) {
      expect(partsOf({ suppliers })).toBe('both');
      expect(partsOf({ suppliers, graphOnly: true })).toBe('chart');
    }
  });

  it('has a chart also for a curve to brew against, and at a machine whose curve comes later', () => {
    expect(partsOf({ hasCurve: true })).toBe('both');
    expect(partsOf({ importsCurve: true })).toBe('both');
  });
});
