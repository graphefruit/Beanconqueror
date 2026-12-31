import { BluetoothTypes, ScaleType } from '../../../classes/devices/types';
import { Settings } from '../../../classes/settings/settings';
import { ScaleRole } from '../../../interfaces/settings/iScaleSetup';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { hasTwoWeights } from '../second-weight-rules';

/** Settings with the given scales, each with its role; the first is in use. */
function withScales(
  ...scales: readonly (readonly [ScaleType, ScaleRole])[]
): ISettings {
  return Object.assign(new Settings(), {
    scale_id: scales[0]?.[0] ?? '',
    scale_type: scales[0]?.[0] ?? null,
    scale_setups: scales.map(([id, role]) => ({ id, role })),
    known_bluetooth_devices: scales.map(([type], index) => ({
      kind: BluetoothTypes.SCALE,
      type,
      id: type,
      name: type,
      label: '',
      last_connected: index,
      platform: '',
    })),
  });
}

describe('hasTwoWeights', () => {
  it('is true for the Timemore with two weights as the only scale', () => {
    expect(
      hasTwoWeights(withScales([ScaleType.TIMEMORESCALE, 'all'])),
    ).toBeTrue();
  });

  it('is true for settings of a version that knew one scale only', () => {
    const settings = Object.assign(new Settings(), {
      scale_id: 'S1',
      scale_type: ScaleType.TIMEMORESCALE,
      scale_setups: undefined,
      known_bluetooth_devices: undefined,
    });
    expect(hasTwoWeights(settings)).toBeTrue();
  });

  it('is false for the scales of the brand with one weight, and without a scale', () => {
    for (const type of [ScaleType.TIMEMORE_BASIC, ScaleType.TIMEMORE_DOT]) {
      expect(hasTwoWeights(withScales([type, 'all'])))
        .withContext(type)
        .toBeFalse();
    }
    expect(hasTwoWeights(new Settings())).toBeFalse();
    expect(
      hasTwoWeights(
        Object.assign(new Settings(), { scale_id: 'S1', scale_type: null }),
      ),
    ).toBeFalse();
  });

  it('asks the scale for filter when espresso has one of its own', () => {
    const espresso = withScales(
      [ScaleType.TIMEMORESCALE, 'espresso'],
      [ScaleType.LUNAR, 'filter'],
    );
    expect(hasTwoWeights(espresso)).toBeFalse();
    const filter = withScales(
      [ScaleType.LUNAR, 'espresso'],
      [ScaleType.TIMEMORESCALE, 'filter'],
    );
    expect(hasTwoWeights(filter)).toBeTrue();
    const everythingElse = withScales(
      [ScaleType.LUNAR, 'espresso'],
      [ScaleType.TIMEMORESCALE, 'all'],
    );
    expect(hasTwoWeights(everythingElse)).toBeTrue();
  });
});
