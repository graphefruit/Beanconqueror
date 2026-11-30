import { graphDeviceStep } from '../graphDeviceStep';

describe('graphDeviceStep', () => {
  const graph = {};

  it('switches the graph between filter and espresso', () => {
    expect(
      graphDeviceStep({ graph, espresso: false }, { graph, espresso: true }),
    ).toBe('switch');
    expect(
      graphDeviceStep({ graph, espresso: true }, { graph, espresso: false }),
    ).toBe('switch');
  });

  it('leaves the graph alone while the kind of method stays', () => {
    expect(
      graphDeviceStep({ graph, espresso: true }, { graph, espresso: true }),
    ).toBe('none');
  });

  it('connects a graph that the previous method hid', () => {
    expect(
      graphDeviceStep(
        { graph: undefined, espresso: false },
        { graph, espresso: true },
      ),
    ).toBe('connect');
    expect(
      graphDeviceStep({ graph: {}, espresso: true }, { graph, espresso: true }),
    ).toBe('connect');
  });

  it('does nothing while no graph is shown', () => {
    expect(
      graphDeviceStep(
        { graph, espresso: false },
        { graph: undefined, espresso: true },
      ),
    ).toBe('none');
  });
});
