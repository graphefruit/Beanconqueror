import { BrewFlow } from '../../../../classes/brew/brewFlow';

/** A brew file with a custom metric whose axis hides it at first. */
export function flowWithMetric(): BrewFlow {
  const flow = new BrewFlow();
  flow.weight = [
    {
      timestamp: '08:00:00.000',
      brew_time: '0.0',
      actual_weight: 0,
      old_weight: 0,
      actual_smoothed_weight: 0,
      old_smoothed_weight: 0,
      calculated_real_flow: 0,
      not_mutated_weight: 0,
    },
    {
      timestamp: '08:00:01.000',
      brew_time: '1.0',
      actual_weight: 2.5,
      old_weight: 0,
      actual_smoothed_weight: 2.4,
      old_smoothed_weight: 0,
      calculated_real_flow: 0,
      not_mutated_weight: 2.6,
    },
  ];
  flow.customMetrics = {
    boiler: [{ timestamp: '08:00:00.500', brew_time: '0.5', value: 92 }],
  };
  flow.customAxes = [
    {
      key: 'boiler',
      name: 'Boiler',
      unit: '°C',
      colorLight: '#00aa00',
      colorDark: '#00ff00',
      hiddenDefault: true,
    },
  ];
  return flow;
}
