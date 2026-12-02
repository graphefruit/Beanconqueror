import { GaggiuinoDevice } from '../gaggiuinoDevice';

describe('Gaggiuino shot in the brew graph', () => {
  // The Gaggiuino sends every value in tenths.
  const shot = {
    datapoints: {
      timeInShot: [0, 15, 312],
      pumpFlow: [0, 18, 25],
      shotWeight: [0, 4, 362],
      pressure: [0, 21, 92],
      temperature: [930, 931, 935],
    },
  };

  it('takes time, pump flow, weight, pressure and temperature divided by 10', () => {
    const flow = GaggiuinoDevice.returnBrewFlowForShotData(shot);

    expect(flow.weight.map((entry) => entry.timestamp)).toEqual([
      '00:00:00.000',
      '00:00:01.500',
      '00:00:31.200',
    ]);
    expect(flow.realtimeFlow.map((entry) => entry.flow_value)).toEqual([
      0, 1.8, 2.5,
    ]);
    expect(flow.weight.map((entry) => entry.actual_weight)).toEqual([
      0, 0.4, 36.2,
    ]);
    expect(flow.pressureFlow.map((entry) => entry.actual_pressure)).toEqual([
      0, 2.1, 9.2,
    ]);
    expect(
      flow.temperatureFlow.map((entry) => entry.actual_temperature),
    ).toEqual([93, 93.1, 93.5]);
  });

  it('gives each series one entry per data point at the same time', () => {
    const flow = GaggiuinoDevice.returnBrewFlowForShotData(shot);
    const timesOf = (series: { timestamp: string }[]) =>
      series.map((entry) => entry.timestamp);
    const times = timesOf(flow.weight);

    for (const series of [
      flow.realtimeFlow,
      flow.pressureFlow,
      flow.temperatureFlow,
    ]) {
      expect(timesOf(series)).toEqual(times);
    }
  });
});
