import { EXPERIENCE_MODE_ENUM } from '../../../../enums/settings/experienceMode';
import { customDimensions } from '../customDimensions';

describe('customDimensions', () => {
  it('maps each value to its Matomo dimension id', () => {
    expect(
      customDimensions({
        appVersion: '9.0.0',
        osVersion: '18.6.2',
        platform: 'ios',
        mode: EXPERIENCE_MODE_ENUM.BEGINNER,
        language: 'zh_TW',
      }),
    ).toEqual([
      [8, '9.0.0'],
      [9, '18.6.2'],
      [10, 'ios'],
      [11, 'beginner'],
      [12, 'zh_TW'],
    ]);
  });

  it('leaves out missing values', () => {
    expect(customDimensions({ platform: 'web', language: 'de' })).toEqual([
      [10, 'web'],
      [12, 'de'],
    ]);
  });

  it('never sends free text', () => {
    expect(
      customDimensions({
        appVersion: '',
        osVersion: 'My iPhone',
        platform: 'a'.repeat(33),
        mode: 'advanced',
      }),
    ).toEqual([[11, 'advanced']]);
  });
});
