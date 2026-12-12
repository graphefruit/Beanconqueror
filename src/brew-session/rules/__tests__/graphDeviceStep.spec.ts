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

  it('connects the devices once while the method changes back and forth with the graph shown', () => {
    // The form opened with the devices of a filter method connected; the
    // graph stays shown whichever method is chosen.
    let connected = { graph, espresso: false };
    const steps = [false, true, false, false, true].map((espresso) => {
      const now = { graph, espresso };
      const step = graphDeviceStep(connected, now);
      if (step !== 'none') {
        connected = now;
      }
      return step;
    });

    expect(steps.filter((step) => step === 'connect')).toEqual([]);
    expect(steps).toEqual(['none', 'switch', 'switch', 'none', 'switch']);
  });
});
